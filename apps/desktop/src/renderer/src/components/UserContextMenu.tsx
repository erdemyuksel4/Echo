import React, { useState, useEffect, useRef } from 'react';
import { colorFor } from './ui/colors';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useHostWindow } from '../hooks/useHostWindow';
import {
  Volume2,
  VolumeX,
  Volume1,
  MessageSquare,
  AtSign,
  Copy,
  Check,
  RotateCcw,
} from 'lucide-react';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';
import { webrtcService } from '../services/webrtc';

export interface ContextMenuUser {
  userId: string;
  displayName: string;
  avatarColor?: string;
  role?: string;
  isLocal?: boolean;
}

interface Props {
  user: ContextMenuUser;
  position: { x: number; y: number };
  onClose: () => void;
}

export const UserContextMenu: React.FC<Props> = ({ user, position, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [adjustedPos, setAdjustedPos] = useState(position);

  const { identity } = useAuthStore();
  const { peerVolumes, peerMuted } = useVoiceStore();

  const isLocal = user.userId === identity?.userId;
  const currentVolume = peerVolumes[user.userId] ?? 1.0;
  const isMuted = Boolean(peerMuted[user.userId]);
  const volumePercent = Math.round(currentVolume * 100);

  const hostWindow = useHostWindow();

  // Auto-adjust positioning to guarantee the menu stays within screen bounds
  useEffect(() => {
    if (!menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const margin = 12;

    let x = position.x;
    let y = position.y;

    if (x + rect.width > hostWindow.innerWidth - margin) {
      x = hostWindow.innerWidth - rect.width - margin;
    }
    if (y + rect.height > hostWindow.innerHeight - margin) {
      y = hostWindow.innerHeight - rect.height - margin;
    }
    if (x < margin) x = margin;
    if (y < margin) y = margin;

    setAdjustedPos({ x, y });
  }, [position, hostWindow]);

  useEscapeClose(true, onClose);

  // Close menu on click outside
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    hostWindow.document.addEventListener('mousedown', handleMouseDown);
    return () => {
      hostWindow.document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [onClose, hostWindow]);

  const handleVolumeChange = (newPercent: number) => {
    const vol = newPercent / 100;
    webrtcService.setPeerVolume(user.userId, vol);
    if (user.userId.startsWith('bot-') && window.echoApi?.music) {
      void window.echoApi.music.setVolume(newPercent, isMuted);
    }
  };

  const handleToggleMute = () => {
    const newMuted = !isMuted;
    webrtcService.setPeerMuted(user.userId, newMuted);
    if (user.userId.startsWith('bot-') && window.echoApi?.music) {
      void window.echoApi.music.setVolume(volumePercent, newMuted);
    }
  };

  const handleOpenDm = () => {
    useDmStore.getState().setActivePeer({
      peerId: user.userId,
      peerName: user.displayName,
      peerColor: user.avatarColor || colorFor(user.userId),
    });
    useChatStore.getState().setActiveGroup(null);
    useChatStore.getState().setActiveChannel(null);
    useChatStore.setState({ activeGroupMeta: null });
    onClose();
  };

  const handleMention = () => {
    const chatInput = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'textarea[data-chat-input], input[data-chat-input]',
    );
    if (chatInput) {
      const mentionText = `@${user.displayName} `;
      chatInput.value += mentionText;
      chatInput.focus();
    } else {
      void window.echoApi.copyToClipboard(`@${user.displayName}`);
    }
    onClose();
  };

  const handleCopyId = async () => {
    await window.echoApi.copyToClipboard(user.userId);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      onClose();
    }, 800);
  };

  const avatarColor = user.avatarColor || colorFor(user.userId);

  return (
    <div
      ref={menuRef}
      style={{ left: `${adjustedPos.x}px`, top: `${adjustedPos.y}px` }}
      className="fixed z-50 w-64 select-none rounded-2xl bg-ink p-2 shadow-panel fade-in duration-100"
    >
      {/* User Header Profile */}
      <div className="flex items-center gap-2.5 rounded-xl bg-panel p-2.5 mb-1.5 border border-line">
        <div
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-white shadow-md ring-1 ring-white/10"
          style={{ backgroundColor: avatarColor }}
        >
          {user.displayName.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-white flex items-center gap-1.5">
            <span>{user.displayName}</span>
            {isLocal && (
              <span className="rounded bg-accent/20 px-1 py-0.5 text-[10px] font-semibold text-accent-soft border border-accent/30">
                Sen
              </span>
            )}
          </div>
          <div className="truncate text-[11px] font-mono text-fg-mute" title={user.userId}>
            ID: {user.userId.substring(0, 10)}...
          </div>
        </div>
      </div>

      {/* Individual Volume Control for Remote Peers */}
      {!isLocal && (
        <div className="p-2 space-y-2 rounded-xl bg-panel border border-line mb-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <div className="flex items-center gap-1.5 font-semibold text-fg-soft">
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : currentVolume > 1.0 ? (
                <Volume2 className="h-3.5 w-3.5 text-accent-soft" />
              ) : currentVolume > 0 ? (
                <Volume1 className="h-3.5 w-3.5 text-fg-soft" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-fg-faint" />
              )}
              <span>Kullanıcı Sesi</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className={`font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                  isMuted
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    : currentVolume > 1.0
                      ? 'bg-accent/20 text-accent-soft border border-accent/30'
                      : 'bg-raised text-fg-soft'
                }`}
              >
                {isMuted ? 'SUSTURULDU' : `%${volumePercent}`}
              </span>
              {currentVolume !== 1.0 && (
                <button
                  type="button"
                  onClick={() => handleVolumeChange(100)}
                  className="rounded p-0.5 text-fg-mute hover:text-white hover:bg-raised transition"
                  title="Varsayılan Sese Sıfırla (%100)"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* Volume Slider (0% to 200%) */}
          <div className="relative flex items-center">
            <input
              type="range"
              min="0"
              max="200"
              step="1"
              value={isMuted ? 0 : volumePercent}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              disabled={isMuted}
              className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-raised accent-accent-hi focus:outline-none ${
                isMuted ? 'opacity-40 cursor-not-allowed' : ''
              }`}
            />
          </div>

          {/* Mute For Me Checkbox Button */}
          <button
            type="button"
            onClick={handleToggleMute}
            className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition border ${
              isMuted
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                : 'bg-panel text-fg-soft border-line hover:bg-raised hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2">
              <VolumeX className={`h-3.5 w-3.5 ${isMuted ? 'text-rose-400' : 'text-fg-mute'}`} />
              <span>Kullanıcıyı Sustur</span>
            </div>
            <div
              className={`h-4 w-4 rounded flex items-center justify-center border transition ${
                isMuted ? 'bg-rose-500 border-rose-400 text-white' : 'border-line bg-raised'
              }`}
            >
              {isMuted && <Check className="h-3 w-3 stroke-[3]" />}
            </div>
          </button>
        </div>
      )}

      {/* Action Buttons */}
      <div className="space-y-0.5">
        {!isLocal && !user.userId.startsWith('bot-') && (
          <button
            type="button"
            onClick={handleOpenDm}
            className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-fg-soft hover:bg-accent hover:text-white transition"
          >
            <MessageSquare className="h-3.5 w-3.5 text-accent-soft group-hover:text-white" />
            <span>Direkt Mesaj Gönder</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleMention}
          className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-fg-soft hover:bg-raised hover:text-white transition"
        >
          <AtSign className="h-3.5 w-3.5 text-fg-mute" />
          <span>Bahset (@{user.displayName})</span>
        </button>

        <div className="h-px bg-card my-1" />

        <button
          type="button"
          onClick={handleCopyId}
          className="w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-semibold text-fg-mute hover:bg-raised hover:text-white transition"
        >
          <div className="flex items-center gap-2.5">
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copied ? 'Kopyalandı!' : 'Kullanıcı ID Kopyala'}</span>
          </div>
          <span className="text-[11px] font-mono text-fg-faint">ID</span>
        </button>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Mic,
  MicOff,
  Headphones,
  PhoneOff,
  VolumeX,
  Monitor,
  MonitorOff,
  Video,
  VideoOff,
  type LucideIcon,
} from 'lucide-react';
import { UserAudioState } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { webrtcService } from '../services/webrtc';
import { ScreenSourcePickerModal } from './ScreenSourcePickerModal';

const CONTROL_TONES = {
  idle: 'bg-card text-fg-soft hover:bg-raised hover:text-white',
  on: 'bg-emerald-600 text-white hover:bg-emerald-500',
  off: 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30',
};

const ControlButton: React.FC<{
  label: string;
  icon: LucideIcon;
  tone: keyof typeof CONTROL_TONES;
  disabled?: boolean;
  onClick: () => void;
}> = ({ label, icon: Icon, tone, disabled, onClick }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className={`flex h-9 items-center justify-center rounded-full transition-colors ${CONTROL_TONES[tone]}`}
  >
    <Icon className="h-4 w-4" />
  </button>
);

export const VoicePanel: React.FC = () => {
  const {
    connectionStatus,
    currentGroupName,
    currentChannelId,
    currentChannelName,
    audioState,
    isSpeaking,
    isCameraActive,
    pingMs,
    localAudioLevel,
    isMicUnavailable,
  } = useVoiceStore();

  const { isSharing, viewerCount, stopSharing } = useScreenShareStore();
  const [showSourcePicker, setShowSourcePicker] = useState(false);
  const [isTogglingCamera, setIsTogglingCamera] = useState(false);

  if (connectionStatus === 'disconnected') {
    return null;
  }

  const isConnected = connectionStatus === 'connected';
  const isDeafened = audioState === UserAudioState.DEAFENED;
  const isMuted = isDeafened || audioState === UserAudioState.MUTED;

  const getRttBadgeColor = (rtt: number) => {
    if (rtt <= 50) return 'text-emerald-400';
    if (rtt <= 120) return 'text-yellow-400';
    return 'text-rose-400';
  };

  const handleDisconnect = () => {
    if (isSharing && currentChannelId) {
      void stopSharing(currentChannelId);
    }
    webrtcService.leave();
  };

  const handleToggleCamera = async () => {
    if (isTogglingCamera) return;
    setIsTogglingCamera(true);
    try {
      await webrtcService.toggleCamera();
    } finally {
      setIsTogglingCamera(false);
    }
  };

  return (
    <>
      <div className="panel shrink-0 select-none p-3">
        {/* Connection status row */}
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex items-center justify-center">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  isConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-ping'
                }`}
              />
              {isSpeaking && (
                <span className="absolute -inset-1 rounded-full bg-emerald-400/40 animate-ping" />
              )}
            </div>
            <div
              className="min-w-0 cursor-pointer hover:opacity-85 transition"
              onClick={() => {
                if (currentChannelId) {
                  useChatStore.getState().setActiveChannel(currentChannelId);
                }
              }}
              title="Ses Sahnesini Görüntüle"
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-xs font-semibold truncate flex items-center gap-1.5 ${
                    isConnected ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {isConnected ? 'Ses Bağlandı' : 'Bağlanıyor...'}
                </span>
                {isConnected && pingMs > 0 && (
                  <span className={`text-[11px] font-mono font-medium ${getRttBadgeColor(pingMs)}`}>
                    {pingMs}ms
                  </span>
                )}
              </div>
              <div
                className="truncate text-[12px] text-fg-mute font-medium"
                title={`${currentChannelName ?? ''} / ${currentGroupName ?? 'Ses'}`}
              >
                {currentChannelName} {currentGroupName ? `/ ${currentGroupName}` : '/ Ses Kanalı'}
              </div>
              {/* Live Mic Activity Bar */}
              <div
                className="mt-1 flex items-center gap-1.5 w-32"
                title={`Mikrofon Sinyali: %${Math.round(localAudioLevel * 100)}`}
              >
                <div className="flex-1 h-1 bg-raised rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 rounded-full ${
                      isSpeaking
                        ? 'bg-emerald-400'
                        : localAudioLevel > 0.05
                          ? 'bg-accent-hi'
                          : 'bg-transparent'
                    }`}
                    style={{ width: `${Math.min(100, Math.round(localAudioLevel * 100))}%` }}
                  />
                </div>
                {isMicUnavailable && (
                  <span className="text-[11px] text-amber-400 font-medium truncate">Sessiz</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {/* Disconnect button */}
            <button
              onClick={handleDisconnect}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white transition-colors hover:bg-rose-500"
              title="Bağlantıyı Kes"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <ControlButton
            label={isCameraActive ? 'Kamerayı Kapat' : 'Kamera Aç'}
            icon={isCameraActive ? Video : VideoOff}
            tone={isCameraActive ? 'on' : 'idle'}
            disabled={isTogglingCamera}
            onClick={() => void handleToggleCamera()}
          />
          <ControlButton
            label={isSharing ? `Yayını Durdur (${viewerCount} izleyici)` : 'Ekran Paylaş'}
            icon={isSharing ? MonitorOff : Monitor}
            tone={isSharing ? 'on' : 'idle'}
            onClick={() => {
              if (!isSharing) setShowSourcePicker(true);
              else if (currentChannelId) void stopSharing(currentChannelId);
            }}
          />
          <ControlButton
            label={isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
            icon={isMuted ? MicOff : Mic}
            tone={isMuted ? 'off' : 'idle'}
            onClick={() => webrtcService.toggleMute()}
          />
          <ControlButton
            label={isDeafened ? 'Sağırlaştırmayı Kaldır' : 'Sağırlaştır'}
            icon={isDeafened ? VolumeX : Headphones}
            tone={isDeafened ? 'off' : 'idle'}
            onClick={() => webrtcService.toggleDeafen()}
          />
        </div>
      </div>

      <ScreenSourcePickerModal
        isOpen={showSourcePicker}
        onClose={() => setShowSourcePicker(false)}
      />
    </>
  );
};

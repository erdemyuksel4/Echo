import React from 'react';
import { Bell, LogIn, Radio, X, type LucideIcon } from 'lucide-react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { webrtcService } from '../services/webrtc';
import { soundService } from '../services/sound';
import { useAuthStore } from '../stores/useAuthStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { setSoundLevel, useSoundLevelStore } from '../stores/useSoundLevelStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { Avatar } from './ui/Avatar';

const VolumeRow: React.FC<{
  label: string;
  /** 1 is the original loudness. */
  level: number;
  max: number;
  picture: React.ReactNode;
  onChange: (level: number) => void;
  /** Lets the person hear the new level. */
  onRelease?: () => void;
}> = ({ label, level, max, picture, onChange, onRelease }) => {
  const percent = Math.round(level * 100);
  return (
    <label className="flex items-center gap-3 rounded-xl px-2 py-2">
      {picture}
      <span className="w-36 shrink-0 truncate text-sm font-semibold text-white">{label}</span>
      <input
        type="range"
        min={0}
        max={max}
        step={5}
        value={percent}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={onRelease}
        onKeyUp={onRelease}
        className="min-w-0 flex-1 cursor-pointer accent-accent-hi"
      />
      <span className="w-12 shrink-0 text-right text-xs text-fg-mute">%{percent}</span>
    </label>
  );
};

const RowIcon: React.FC<{ icon: LucideIcon }> = ({ icon: Icon }) => (
  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-accent-soft">
    <Icon className="h-4 w-4" />
  </span>
);

/** Every sound that can be heard in the voice channel, each with its own volume. */
export const VolumeDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const myUserId = useAuthStore((s) => s.identity?.userId);
  const { currentChannelId, channelParticipants, peerVolumes, peerMuted } = useVoiceStore();
  const { viewingShare, viewerVolume, setViewerVolume } = useScreenShareStore();
  const levels = useSoundLevelStore();
  useEscapeClose(true, onClose);

  const others = (channelParticipants[currentChannelId ?? ''] ?? []).filter(
    (p) => p.userId !== myUserId,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Ses düzeyleri"
        className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl bg-panel p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="panel-title">Ses düzeyleri</h2>
          <button type="button" autoFocus onClick={onClose} className="icon-button" title="Kapat">
            <X className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto">
          {others.map((p) => (
            <VolumeRow
              key={p.userId}
              label={p.displayName}
              level={peerMuted[p.userId] ? 0 : (peerVolumes[p.userId] ?? 1)}
              max={200}
              picture={
                <Avatar
                  id={p.userId}
                  name={p.displayName}
                  size={32}
                  isBot={p.isBot || p.userId.startsWith('bot-')}
                />
              }
              onChange={(level) => {
                if (peerMuted[p.userId]) webrtcService.setPeerMuted(p.userId, false);
                webrtcService.setPeerVolume(p.userId, level);
              }}
            />
          ))}
          {viewingShare && (
            <VolumeRow
              label="İzlediğin yayın"
              level={viewerVolume}
              max={100}
              picture={<RowIcon icon={Radio} />}
              onChange={setViewerVolume}
            />
          )}
          <VolumeRow
            label="Giriş / çıkış sesleri"
            level={levels.joinLeave}
            max={200}
            picture={<RowIcon icon={LogIn} />}
            onChange={(level) => {
              setSoundLevel('joinLeave', level);
              webrtcService.applyAllPeerGains();
            }}
            onRelease={() => soundService.play('join')}
          />
          <VolumeRow
            label="Bildirim sesleri"
            level={levels.notifications}
            max={200}
            picture={<RowIcon icon={Bell} />}
            onChange={(level) => setSoundLevel('notifications', level)}
            onRelease={() => soundService.play('message')}
          />
        </div>
      </div>
    </div>
  );
};

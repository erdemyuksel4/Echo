import React, { useState } from 'react';
import {
  Bell,
  Drum,
  LogIn,
  MessageSquare,
  Mic,
  Music,
  Radio,
  UserRound,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';
import { shownParticipants } from '@echo/shared';
import { soundService, type SoundName } from '../services/sound';
import { getVoiceSound } from '../services/voiceSounds';
import { webrtcService } from '../services/webrtc';
import { useAuthStore } from '../stores/useAuthStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import {
  setSoundLevel,
  SOUND_CATEGORIES,
  useSoundLevelStore,
  type SoundCategory,
} from '../stores/useSoundLevelStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { AlertSoundPicker } from './AlertSoundPicker';
import { Avatar } from './ui/Avatar';

const KINDS: Record<SoundCategory, { icon: LucideIcon; sample: SoundName }> = {
  alerts: { icon: Bell, sample: 'alert' },
  messages: { icon: MessageSquare, sample: 'message' },
  voice: { icon: LogIn, sample: 'join' },
  personal: { icon: UserRound, sample: 'join' },
  effects: { icon: Drum, sample: 'message' },
  streams: { icon: Radio, sample: 'streamStart' },
  music: { icon: Music, sample: 'botJoin' },
  ownMic: { icon: Mic, sample: 'unmute' },
};

function playSample(kind: SoundCategory): void {
  const own = kind === 'personal' ? getVoiceSound('join') : null;
  if (own) soundService.playVoiceSound(own);
  else soundService.play(KINDS[kind].sample, kind);
}

const VolumeRow: React.FC<{
  label: string;
  /** 1 is the original loudness. */
  level: number;
  max?: number;
  picture: React.ReactNode;
  onChange: (level: number) => void;
  /** Lets the person hear the new level. */
  onRelease?: () => void;
}> = ({ label, level, max = 200, picture, onChange, onRelease }) => {
  const percent = Math.round(level * 100);
  const isOff = percent === 0;
  const Icon = isOff ? VolumeX : Volume2;
  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-1.5" data-volume={label}>
      {picture}
      <span className="w-40 shrink-0 truncate text-sm font-semibold text-white">{label}</span>
      <input
        type="range"
        aria-label={label}
        min={0}
        max={max}
        step={5}
        value={percent}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        onPointerUp={onRelease}
        onKeyUp={onRelease}
        className="min-w-0 flex-1 cursor-pointer accent-accent-hi"
      />
      <span className="w-11 shrink-0 text-right text-xs text-fg-mute">%{percent}</span>
      <button
        type="button"
        className="icon-button shrink-0"
        title={isOff ? `${label}: sesi aç` : `${label}: sesi kapat`}
        onClick={() => onChange(isOff ? 1 : 0)}
      >
        <Icon className={`h-4 w-4 ${isOff ? 'text-rose-400' : ''}`} />
      </button>
    </div>
  );
};

const RowIcon: React.FC<{ icon: LucideIcon }> = ({ icon: Icon }) => (
  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-accent-soft">
    <Icon className="h-4 w-4" />
  </span>
);

/** The people in the voice channel, the music bot and the stream being watched. */
const LiveSounds: React.FC = () => {
  const myUserId = useAuthStore((s) => s.identity?.userId);
  const { currentChannelId, channelParticipants, peerVolumes, peerMuted } = useVoiceStore();
  const { viewingShare, viewerVolume, setViewerVolume } = useScreenShareStore();
  const others = shownParticipants(channelParticipants[currentChannelId ?? '']).filter(
    (p) => p.userId !== myUserId,
  );
  if (others.length === 0 && !viewingShare) return null;

  return (
    <section>
      <h3 className="section-label mb-1 px-2">Şu an duydukların</h3>
      {others.map((p) => (
        <VolumeRow
          key={p.userId}
          label={p.displayName}
          level={peerMuted[p.userId] ? 0 : (peerVolumes[p.userId] ?? 1)}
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
    </section>
  );
};

/** One slider for everything that can be heard in Echo. */
export const SoundMixer: React.FC = () => {
  const levels = useSoundLevelStore();
  const [isOn, setIsOn] = useState(soundService.isEnabled());

  return (
    <div className="space-y-4">
      <LiveSounds />
      <section>
        <h3 className="section-label mb-1 px-2">Echo&apos;nun sesleri</h3>
        {isOn ? (
          SOUND_CATEGORIES.map(({ id, label }) => (
            <VolumeRow
              key={id}
              label={label}
              level={levels[id]}
              picture={<RowIcon icon={KINDS[id].icon} />}
              onChange={(level) => {
                setSoundLevel(id, level);
                if (id === 'personal' || id === 'effects') webrtcService.applyAllPeerGains();
              }}
              onRelease={() => playSample(id)}
            />
          ))
        ) : (
          <div className="flex items-center justify-between gap-3 px-2 text-xs text-fg-mute">
            Uygulama sesleri kapalı.
            <button
              type="button"
              className="pill-quiet"
              onClick={() => {
                soundService.setEnabled(true);
                setIsOn(true);
              }}
            >
              Aç
            </button>
          </div>
        )}
      </section>
      {isOn && <AlertSoundPicker />}
    </div>
  );
};

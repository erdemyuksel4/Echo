import React, { useRef, useState, useEffect } from 'react';
import {
  Volume2,
  Mic,
  MicOff,
  Headphones,
  VolumeX,
  Video,
  VideoOff,
  PhoneOff,
  Users,
  Radio,
} from 'lucide-react';
import {
  type Channel,
  type VoiceParticipant,
  type ScreenShareState,
  UserAudioState,
  computeAudioState,
} from '@echo/shared';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { webrtcService } from '../services/webrtc';
import { Avatar } from './ui/Avatar';
import { colorFor } from './ui/colors';
import { UserContextMenu, type ContextMenuUser } from './UserContextMenu';
import { StreamTile } from './stream/StreamTile';
import { RemoteControlPromptModal } from './RemoteControlPromptModal';

interface Props {
  channel: Channel;
}

interface ParticipantTileProps {
  participant: VoiceParticipant;
  isLocal: boolean;
  stream?: MediaStream;
  isSpeaking: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  peerVolume?: number;
  isPeerMuted?: boolean;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const ParticipantTile: React.FC<ParticipantTileProps> = ({
  participant,
  isLocal,
  stream,
  isSpeaking,
  isMuted,
  isDeafened,
  peerVolume,
  isPeerMuted,
  onContextMenu,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ownColor = useAuthStore((state) => state.identity?.avatarColor);
  const avatarColor = isLocal ? ownColor : undefined;

  const attachVideo = (el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch((e) => console.warn('Tile video play error:', e));
    }
  };

  useEffect(() => {
    if (videoRef.current && stream) {
      if (videoRef.current.srcObject !== stream) {
        videoRef.current.srcObject = stream;
      }
      void videoRef.current.play().catch((e) => console.warn('Tile video play error:', e));
    }
  }, [stream, participant.camera]);

  const hasVideo = Boolean(stream && participant.camera);

  return (
    <div
      onContextMenu={onContextMenu}
      className={`group relative flex flex-col items-center justify-center rounded-2xl bg-card border-[3px] overflow-hidden aspect-video cursor-pointer transition-colors ${
        isSpeaking ? 'border-emerald-400' : 'border-transparent'
      }`}
      title={isLocal ? 'Senin kartın' : `${participant.displayName} (Sağ tıklayarak ses ayarla)`}
    >
      {hasVideo ? (
        <video
          ref={attachVideo}
          autoPlay
          playsInline
          muted={true}
          className={`w-full h-full object-cover rounded-2xl ${isLocal ? '-scale-x-100' : ''}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-3">
          <div className="relative flex items-center justify-center">
            <Avatar
              id={participant.userId}
              name={participant.displayName}
              color={avatarColor}
              size={84}
              isBot={participant.isBot}
              isSpeaking={isSpeaking}
            />
          </div>
        </div>
      )}

      {/* Top badges (Live Camera badge) */}
      {hasVideo && (
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-md bg-card px-2 py-0.5 border border-line text-[12px] font-medium text-fg-soft">
          <Video className="h-3 w-3 text-emerald-400" />
          <span>Kamera</span>
        </div>
      )}

      {/* Bottom info bar */}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between rounded-xl bg-ink px-3 py-1.5 border border-line transition-opacity ">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`truncate text-xs font-semibold ${
              isSpeaking ? 'text-emerald-300' : 'text-fg'
            }`}
          >
            {participant.displayName}
          </span>
          {participant.isBot && (
            <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm shadow-accent/50">
              BOT
            </span>
          )}
          {isLocal && (
            <span className="shrink-0 rounded bg-accent/20 px-1.5 py-0.5 text-[11px] font-medium text-accent-soft border border-accent/30">
              Sen
            </span>
          )}
          {!isLocal && isPeerMuted && (
            <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 border border-rose-500/30">
              Susturdun
            </span>
          )}
          {!isLocal && !isPeerMuted && peerVolume !== undefined && peerVolume !== 1.0 && (
            <span
              className="shrink-0 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-accent-soft border border-accent/30"
              title={`Özel Ses Seviyesi: %${Math.round(peerVolume * 100)}`}
            >
              %{Math.round(peerVolume * 100)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isMuted && (
            <span
              className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30"
              title="Mikrofon Susturuldu"
            >
              <MicOff className="h-3 w-3" />
            </span>
          )}
          {isDeafened && (
            <span
              className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500/20 text-rose-400 border border-rose-500/30"
              title="Sağırlaştırıldı"
            >
              <VolumeX className="h-3 w-3" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const VoiceStageView: React.FC<Props> = ({ channel }) => {
  const [isTogglingCamera, setIsTogglingCamera] = useState(false);

  const { identity } = useAuthStore();
  const { activeGroupMeta } = useChatStore();
  const {
    currentChannelId,
    channelParticipants,
    audioState,
    isCameraActive,
    cameraStreams,
    pingMs,
    peerVolumes,
    peerMuted,
  } = useVoiceStore();

  const [contextMenu, setContextMenu] = useState<{
    user: ContextMenuUser;
    position: { x: number; y: number };
  } | null>(null);

  const { isSharing, stopSharing, activeShares } = useScreenShareStore();

  const isCurrentChannel = currentChannelId === channel.id;
  const participants = channelParticipants[channel.id] ?? [];

  // Active screen shares for this channel
  const channelShares = activeShares.filter((s) => s.channelId === channel.id);
  const isLocalSharingHere = isSharing && currentChannelId === channel.id;
  const hasLocalInShares = channelShares.some((s) => s.userId === identity?.userId);
  const effectiveShares: ScreenShareState[] = [...channelShares];
  if (isLocalSharingHere && !hasLocalInShares && identity) {
    effectiveShares.push({
      channelId: channel.id,
      userId: identity.userId,
      displayName: identity.displayName,
      isSharing: true,
      quality: '720p30',
      mode: 'motion',
      hasAudio: false,
      viewersCount: 0,
    });
  }

  const handleToggleCamera = async () => {
    if (isTogglingCamera) return;
    setIsTogglingCamera(true);
    try {
      await webrtcService.toggleCamera();
    } finally {
      setIsTogglingCamera(false);
    }
  };

  const handleJoinOrLeave = () => {
    if (!isCurrentChannel && activeGroupMeta) {
      void webrtcService.join(activeGroupMeta.id, activeGroupMeta.name, channel.id, channel.name);
    } else if (isCurrentChannel) {
      if (isSharing) {
        void stopSharing(channel.id);
      }
      webrtcService.leave();
    }
  };

  // Determine grid columns based on total tile count (participants + screen shares)
  const totalCount = Math.max(1, participants.length + effectiveShares.length);
  // A lone avatar needs far less room than a camera or a shared screen.
  const hasPicture = effectiveShares.length > 0 || participants.some((p) => p.camera);
  const gridLayoutClass =
    totalCount === 1
      ? `grid-cols-1 ${hasPicture ? 'max-w-3xl' : 'max-w-md'}`
      : totalCount === 2
        ? 'grid-cols-1 md:grid-cols-2 max-w-5xl'
        : totalCount <= 4
          ? 'grid-cols-2 max-w-5xl'
          : totalCount <= 6
            ? 'grid-cols-2 lg:grid-cols-3 max-w-6xl'
            : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4 max-w-7xl';

  return (
    <div className="panel relative flex max-h-full min-w-0 flex-1 select-none flex-col">
      {/* Header bar */}
      <div className="panel-header z-10">
        <div className="flex items-center gap-3 min-w-0">
          <Volume2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="panel-title !text-base">{channel.name}</h1>
              {isCurrentChannel && pingMs > 0 && (
                <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded font-semibold">
                  {pingMs}ms
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-fg-mute font-medium">
              <Users className="h-3.5 w-3.5" />
              <span>{participants.length} Katılımcı</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Video Stage Area */}
      <div className="min-h-0 flex-auto overflow-y-auto p-4 flex flex-col items-center justify-center">
        {participants.length === 0 && effectiveShares.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-4 text-center max-w-sm p-8 rounded-3xl bg-card">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-lg shadow-emerald-500/10">
              <Radio className="h-8 w-8 animate-pulse" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white mb-1">Kanalda kimse yok</h2>
              <p className="text-xs text-fg-mute leading-relaxed">
                Bu ses kanalında henüz kimse bulunmuyor. Konuşmayı başlatmak veya kamera açmak için
                aşağıdaki düğmeyle katılın.
              </p>
            </div>
            <button
              onClick={handleJoinOrLeave}
              className="flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition shadow-lg shadow-emerald-600/20"
            >
              <Volume2 className="h-4 w-4" />
              <span>Kanala Katıl</span>
            </button>
          </div>
        ) : (
          <>
            <div className={`grid w-full gap-3.5 my-auto ${gridLayoutClass}`}>
              {/* Screen share tiles in stage center */}
              {effectiveShares.map((s) => (
                <StreamTile
                  key={`share-${s.userId}`}
                  share={s}
                  isLocal={s.userId === identity?.userId}
                  channelId={channel.id}
                />
              ))}

              {/* Participant camera/voice tiles */}
              {participants.map((p) => {
                const isLocal = p.userId === identity?.userId;
                const stream = isLocal
                  ? cameraStreams['local'] || cameraStreams[p.userId]
                  : cameraStreams[p.userId];
                const pAudioState = isLocal
                  ? audioState
                  : computeAudioState({
                      muted: p.muted,
                      deafened: p.deafened,
                      speaking: p.speaking,
                    });
                const speaking = pAudioState === UserAudioState.SPEAKING;
                const muted = pAudioState === UserAudioState.MUTED;
                const deafened = pAudioState === UserAudioState.DEAFENED;

                return (
                  <ParticipantTile
                    key={p.userId}
                    participant={p}
                    isLocal={isLocal}
                    stream={stream}
                    isSpeaking={speaking}
                    isMuted={muted}
                    isDeafened={deafened}
                    peerVolume={peerVolumes[p.userId]}
                    isPeerMuted={peerMuted[p.userId]}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({
                        user: {
                          userId: p.userId,
                          displayName: p.displayName,
                          avatarColor: colorFor(p.userId),
                          isLocal,
                        },
                        position: { x: e.clientX, y: e.clientY },
                      });
                    }}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Bottom Floating Controls Toolbar */}
      {isCurrentChannel &&
        (() => {
          const isMuted =
            audioState === UserAudioState.MUTED || audioState === UserAudioState.DEAFENED;
          const isDeafened = audioState === UserAudioState.DEAFENED;

          return (
            <div className="p-3 flex justify-center z-10">
              <div className="flex items-center gap-2 rounded-full bg-ink p-2">
                {/* Camera Toggle Button */}
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  disabled={isTogglingCamera}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                    isCameraActive
                      ? 'bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-500 shadow-sm shadow-emerald-500/20'
                      : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
                  }`}
                  title={isCameraActive ? 'Kamerayı Kapat' : 'Kamerayı Aç'}
                >
                  {isCameraActive ? (
                    <Video className="h-4 w-4" />
                  ) : (
                    <VideoOff className="h-4 w-4 text-fg-mute" />
                  )}
                  <span className="hidden sm:inline">
                    {isCameraActive ? 'Kamera Açık' : 'Kamera Aç'}
                  </span>
                </button>

                {/* Microphone Mute Button */}
                <button
                  type="button"
                  onClick={() => webrtcService.toggleMute()}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                    isMuted
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                      : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
                  }`}
                  title={isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Sustur'}
                >
                  {isMuted ? (
                    <MicOff className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Mic className="h-4 w-4 text-emerald-400" />
                  )}
                  <span className="hidden sm:inline">{isMuted ? 'Susturuldu' : 'Sustur'}</span>
                </button>

                {/* Deafen Button */}
                <button
                  type="button"
                  onClick={() => webrtcService.toggleDeafen()}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                    isDeafened
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                      : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
                  }`}
                  title={isDeafened ? 'Sağırlaştırmayı Kaldır' : 'Sağırlaştır'}
                >
                  {isDeafened ? (
                    <VolumeX className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Headphones className="h-4 w-4 text-accent-soft" />
                  )}
                  <span className="hidden sm:inline">{isDeafened ? 'Sağır' : 'Kulaklık'}</span>
                </button>

                <div className="h-6 w-px bg-raised mx-1" />

                {/* Disconnect Button */}
                <button
                  type="button"
                  onClick={handleJoinOrLeave}
                  className="flex items-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition shadow-lg shadow-rose-600/20"
                  title="Ses Kanalından Ayrıl"
                >
                  <PhoneOff className="h-4 w-4" />
                  <span className="hidden sm:inline">Ayrıl</span>
                </button>
              </div>
            </div>
          );
        })()}
      {contextMenu && (
        <UserContextMenu
          user={contextMenu.user}
          position={contextMenu.position}
          onClose={() => setContextMenu(null)}
        />
      )}
      <RemoteControlPromptModal />
    </div>
  );
};

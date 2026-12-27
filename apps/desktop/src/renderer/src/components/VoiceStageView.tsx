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
  Maximize2,
  Minimize2,
  Users,
  Radio,
  Monitor,
  MonitorOff,
  Eye,
  EyeOff,
  Loader2,
  Circle,
  Square,
  Pen,
  MousePointer2,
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
import { useRecordingStore, formatRecordingDuration } from '../stores/useRecordingStore';
import { useAnnotationStore } from '../stores/useAnnotationStore';
import { useRemoteControlStore } from '../stores/useRemoteControlStore';
import { screenRecorderService } from '../services/screenRecorder';
import { wsService } from '../services/websocket';
import { webrtcService } from '../services/webrtc';
import { useScreenShareViewerDucking } from '../hooks/useScreenShareViewerDucking';
import { MemberListToggle } from './MemberListToggle';
import { Avatar } from './ui/Avatar';
import { colorFor } from './ui/colors';
import { UserContextMenu, type ContextMenuUser } from './UserContextMenu';
import { ScreenAnnotationOverlay } from './ScreenAnnotationOverlay';
import { RemoteControlOverlay } from './RemoteControlOverlay';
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

interface ScreenShareTileProps {
  share: ScreenShareState;
  isLocal: boolean;
  channelId: string;
}

const ScreenShareTile: React.FC<ScreenShareTileProps> = ({ share, isLocal, channelId }) => {
  const {
    localStream,
    viewingShare,
    watchStream,
    stopWatching,
    stopSharing,
    openModalViewer,
    viewerVolume,
    isViewerMuted,
    setViewerVolume,
    setIsViewerMuted,
  } = useScreenShareStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const isCurrentlyViewing = isLocal || viewingShare?.userId === share.userId;
  const stream = isLocal ? localStream : viewingShare?.stream;
  const isLoading = !isLocal && viewingShare?.userId === share.userId && viewingShare.isLoading;

  const { isRecording, isSaving, recordingTargetName, durationSeconds } = useRecordingStore();
  const isDrawingOpen = useAnnotationStore((s) => s.isDrawingOpen);
  const { isControlling, controllingStreamUserId } = useRemoteControlStore();
  const isControllingThis = isControlling && controllingStreamUserId === share.userId;
  const targetId = isLocal ? 'Senin Ekranın' : share.displayName;
  const isThisRecording = isRecording && recordingTargetName === targetId;

  const { isDucked, effectiveVolume } = useScreenShareViewerDucking({
    videoRef,
    userVolume: viewerVolume,
    isMuted: isViewerMuted,
    isLocal,
  });

  const attachVideo = (el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      el.muted = isLocal || isViewerMuted || effectiveVolume === 0;
      if (!isLocal) {
        el.volume = isViewerMuted ? 0 : effectiveVolume;
      }
      void el.play().catch((e) => console.warn('Tile video play error:', e));
    }
  };

  useEffect(() => {
    if (videoRef.current && stream) {
      if (videoRef.current.srcObject !== stream) {
        videoRef.current.srcObject = stream;
      }
      videoRef.current.muted = isLocal || isViewerMuted || effectiveVolume === 0;
      if (!isLocal) {
        videoRef.current.volume = isViewerMuted ? 0 : effectiveVolume;
      }
      void videoRef.current.play().catch((e) => console.warn('Tile video play error:', e));
    }
  }, [stream, isLocal, isViewerMuted, effectiveVolume]);

  const toggleTileFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFs = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  return (
    <div
      ref={containerRef}
      className={`group relative flex flex-col items-center justify-center rounded-2xl bg-ink border border-line overflow-hidden aspect-video shadow-xl transition-all duration-200 hover:border-line ${
        isFullscreen ? 'w-full h-full rounded-none' : ''
      }`}
    >
      {isCurrentlyViewing ? (
        <>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 text-fg-mute">
              <Loader2 className="h-8 w-8 animate-spin text-accent-soft" />
              <span className="text-xs font-semibold text-fg-soft">
                {share.displayName} kullanıcısının yayınına bağlanılıyor...
              </span>
            </div>
          ) : stream ? (
            <>
              <video
                ref={attachVideo}
                autoPlay
                playsInline
                muted={isLocal}
                className="w-full h-full object-contain bg-black"
              />
              <ScreenAnnotationOverlay
                channelId={channelId}
                streamUserId={share.userId}
                isLocal={isLocal}
              />
              <RemoteControlOverlay
                channelId={channelId}
                streamUserId={share.userId}
                isLocal={isLocal}
              />
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 text-fg-faint text-xs">
              <Monitor className="h-8 w-8 text-fg-faint" />
              <span>Yayın hazırlanıyor...</span>
            </div>
          )}

          {/* Top Bar Hover Overlay */}
          <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between z-10 opacity-0 group-hover:opacity-100 transition-opacity ">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[12px] font-semibold text-white shadow">
                <Radio className="h-3 w-3 animate-pulse" />
                <span>CANLI</span>
              </div>
              {isThisRecording && (
                <div className="flex items-center gap-1.5 rounded-md bg-rose-700/90 text-white px-2 py-0.5 text-[12px] font-mono font-semibold shadow border border-rose-500 animate-pulse">
                  <span className="h-2 w-2 rounded-full bg-white" />
                  <span>REC {formatRecordingDuration(durationSeconds)}</span>
                </div>
              )}
              <span className="rounded-md bg-ink px-2 py-0.5 text-[12px] font-medium text-fg-soft border border-line">
                {isLocal ? 'Senin Ekranın' : `${share.displayName} kullanıcısının ekranı`}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleTileFullscreen}
                className="rounded-lg bg-ink p-1.5 text-fg-soft hover:text-white hover:bg-raised transition border border-line"
                title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={openModalViewer}
                className="rounded-lg bg-ink p-1.5 text-fg-soft hover:text-white hover:bg-raised transition border border-line"
                title="Ayrı Pencerede Büyüt"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Always visible REC indicator when recording */}
          {isThisRecording && (
            <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-md bg-rose-600/90 text-white px-2.5 py-1 text-xs font-mono font-semibold shadow-lg border border-rose-400 group-hover:hidden">
              <span className="h-2 w-2 rounded-full bg-white animate-ping" />
              <span>REC {formatRecordingDuration(durationSeconds)}</span>
            </div>
          )}

          {/* Bottom Bar Controls Overlay */}
          <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between rounded-xl bg-ink px-3 py-1.5 border border-line opacity-0 group-hover:opacity-100 transition-opacity ">
            <div className="flex items-center gap-2 min-w-0">
              <Monitor className="h-3.5 w-3.5 text-accent-soft shrink-0" />
              <span className="text-xs font-semibold text-white truncate">
                {isLocal ? 'Ekran Paylaşımın' : share.displayName}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Screen Stream Recording Button */}
              {stream &&
                (isThisRecording ? (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void screenRecorderService.stopRecording()}
                    className="flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 text-xs font-semibold shadow transition cursor-pointer"
                    title="Kaydı Durdur ve Bilgisayarına Kaydet"
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Square className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {isSaving
                        ? 'Kaydediliyor...'
                        : `Kaydı Bitir (${formatRecordingDuration(durationSeconds)})`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => screenRecorderService.startRecording(stream, targetId)}
                    className="flex items-center gap-1.5 rounded-lg bg-panel hover:bg-raised text-fg hover:text-white px-2.5 py-1 text-xs font-semibold border border-line shadow transition disabled:opacity-40 cursor-pointer"
                    title={
                      isRecording
                        ? 'Şu anda başka bir kayıt yapılıyor'
                        : 'Bu yayını bilgisayarına kaydet (.webm)'
                    }
                  >
                    <Circle className="h-3 w-3 text-rose-500 fill-rose-500" />
                    <span>Kaydet</span>
                  </button>
                ))}

              {/* Screen Annotation / Drawing Tool Toggle */}
              {stream && (
                <button
                  type="button"
                  onClick={() => useAnnotationStore.getState().toggleDrawingOpen()}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold border shadow transition cursor-pointer ${
                    isDrawingOpen
                      ? 'bg-accent text-white border-accent shadow-accent/20'
                      : 'bg-panel hover:bg-raised text-fg hover:text-white border-line'
                  }`}
                  title={isDrawingOpen ? 'Çizim Aracını Kapat' : 'Ekrana Çizim Yap'}
                >
                  <Pen className="h-3 w-3" />
                  <span>Çizim</span>
                </button>
              )}

              {/* Remote Control Button for Viewers */}
              {!isLocal &&
                stream &&
                (isControllingThis ? (
                  <button
                    type="button"
                    onClick={() => {
                      wsService.sendRemoteControlStop(channelId, share.userId);
                      useRemoteControlStore.getState().reset();
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 text-xs font-semibold shadow transition cursor-pointer"
                    title="Uzaktan Kontrolü Bırak (veya ESC)"
                  >
                    <MousePointer2 className="h-3.5 w-3.5" />
                    <span>Kontrolü Bırak</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => wsService.sendRemoteControlRequest(channelId, share.userId)}
                    className="flex items-center gap-1.5 rounded-lg bg-panel hover:bg-raised text-fg hover:text-white px-2.5 py-1 text-xs font-semibold border border-line shadow transition cursor-pointer"
                    title="Yayıncının bilgisayarını kontrol etmek için izin iste"
                  >
                    <MousePointer2 className="h-3.5 w-3.5 text-accent-soft" />
                    <span>Kontrol İste</span>
                  </button>
                ))}

              {/* Audio Volume Controls for Viewers */}
              {!isLocal && (
                <div className="flex items-center gap-1.5 rounded-lg bg-panel px-2 py-1 border border-line shadow">
                  <button
                    type="button"
                    onClick={() => setIsViewerMuted(!isViewerMuted)}
                    className="text-fg-soft hover:text-white transition"
                    title={isViewerMuted ? 'Yayın Sesini Aç' : 'Yayın Sesini Sustur'}
                  >
                    {isViewerMuted || viewerVolume === 0 ? (
                      <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-fg" />
                    )}
                  </button>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={isViewerMuted ? 0 : viewerVolume}
                    onChange={(e) => {
                      setViewerVolume(parseFloat(e.target.value));
                      if (isViewerMuted) setIsViewerMuted(false);
                    }}
                    className="w-16 h-1 accent-accent-hi cursor-pointer bg-raised-hi rounded-lg"
                    title={`Yayın Sesi: %${Math.round((isViewerMuted ? 0 : viewerVolume) * 100)}`}
                  />
                  {isDucked && (
                    <span
                      className="text-[11px] font-semibold text-amber-300 bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 rounded animate-pulse"
                      title="Konuştuğunuz için sesiniz yayından yankılanmasın diye yayın sesi otomatik olarak kısıldı"
                    >
                      Yankı Koruması
                    </span>
                  )}
                </div>
              )}

              {isLocal ? (
                <button
                  type="button"
                  onClick={() => stopSharing(channelId)}
                  className="flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 text-xs font-semibold shadow transition"
                >
                  <MonitorOff className="h-3.5 w-3.5" />
                  <span>Yayını Durdur</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => stopWatching()}
                  className="flex items-center gap-1.5 rounded-lg bg-raised hover:bg-rose-600 text-fg hover:text-white px-2.5 py-1 text-xs font-semibold border border-line transition"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>İzlemeyi Bırak</span>
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        /* Remote preview card: Click to watch */
        <div className="flex flex-col items-center justify-center p-6 text-center select-none w-full h-full bg-gradient-to-b from-panel to-ink">
          <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[12px] font-semibold text-white shadow-md">
            <Radio className="h-3 w-3 animate-pulse" />
            <span>CANLI YAYIN</span>
          </div>

          <div className="relative mb-3">
            <Avatar id={share.userId} name={share.displayName} size={64} />
            <div className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow">
              <Monitor className="h-3.5 w-3.5" />
            </div>
          </div>

          <h3 className="text-sm font-semibold text-white">{share.displayName}</h3>
          <p className="text-xs text-fg-mute mt-0.5">ekranını paylaşıyor</p>

          <button
            type="button"
            onClick={() => watchStream(share.userId, share.displayName, channelId)}
            className="mt-4 flex items-center gap-2 rounded-full bg-accent hover:bg-accent-hi active:scale-95 text-white px-4 py-2 text-xs font-semibold transition shadow-lg shadow-accent/30 cursor-pointer"
          >
            <Eye className="h-4 w-4" />
            <span>Yayını İzle</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const VoiceStageView: React.FC<Props> = ({ channel }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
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

  // Toggle fullscreen mode
  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen();
      setIsFullscreen(true);
    } else {
      void document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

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
    <div
      ref={containerRef}
      className="panel relative flex max-h-full min-w-0 flex-1 select-none flex-col"
    >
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

        <div className="flex items-center gap-2">
          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="icon-button"
            title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <MemberListToggle />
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
                <ScreenShareTile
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

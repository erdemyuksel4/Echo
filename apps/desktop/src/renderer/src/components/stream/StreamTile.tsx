import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  MonitorOff,
  PanelTop,
  Radio,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ScreenShareState } from '@echo/shared';
import { useScreenShareStore } from '../../stores/useScreenShareStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { formatRecordingDuration, useRecordingStore } from '../../stores/useRecordingStore';
import { screenRecorderService } from '../../services/screenRecorder';
import { showsWholeScreen } from '../../services/screenShare/screenCaptureService';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useHostWindow } from '../../hooks/useHostWindow';
import { useScreenShareViewerDucking } from '../../hooks/useScreenShareViewerDucking';
import { togglePanel } from '../../services/panelWindows';
import { useIsPanelDetached } from '../../stores/usePanelWindowStore';
import { PanelDockStrip } from '../panels/PanelDockStrip';
import { Avatar } from '../ui/Avatar';
import { StreamQuality } from './StreamQuality';
import { ContextMenu, type MenuItems, type MenuPosition } from '../ui/ContextMenu';

interface Props {
  share: ScreenShareState;
  isLocal: boolean;
  channelId: string;
}

const LIVE_BADGE =
  'flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[12px] font-semibold text-white';
const CORNER_BUTTON =
  'flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white transition-colors hover:bg-black';

export const StreamTile: React.FC<Props> = ({ share, isLocal, channelId }) => {
  const viewingShare = useScreenShareStore((s) => s.viewingShare);
  const isWatching = isLocal || viewingShare?.userId === share.userId;
  return isWatching ? (
    <WatchedStream share={share} isLocal={isLocal} channelId={channelId} />
  ) : (
    <StreamInvitation share={share} channelId={channelId} />
  );
};

const StreamInvitation: React.FC<Omit<Props, 'isLocal'>> = ({ share, channelId }) => {
  const watchStream = useScreenShareStore((s) => s.watchStream);
  const isInChannel = useVoiceStore((s) => s.currentChannelId === channelId);
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-2xl bg-ink p-3 text-center">
      <div className={`${LIVE_BADGE} absolute left-3 top-3`}>
        <Radio className="h-3 w-3" />
        <span>Canlı</span>
      </div>
      <Avatar id={share.userId} name={share.displayName} size={64} className="mb-3" />
      <h3 className="text-sm font-semibold text-white">{share.displayName}</h3>
      <p className="mt-0.5 text-xs text-fg-mute">ekranını paylaşıyor</p>
      {isInChannel ? (
        <button
          type="button"
          onClick={() => void watchStream(share.userId, share.displayName, channelId)}
          className="pill-primary mt-4"
        >
          <Eye className="h-4 w-4" />
          <span>İzle</span>
        </button>
      ) : (
        <p className="mt-4 text-xs text-fg-soft">İzlemek için bu ses kanalına katıl</p>
      )}
    </div>
  );
};

const WatchedStream: React.FC<Props> = ({ share, isLocal, channelId }) => {
  const hostDocument = useHostWindow().document;
  // The watched stream leaves the voice room while it has its own window.
  const isStreamDetached = useIsPanelDetached('stream') && !isLocal;
  const {
    localStream,
    viewingShare,
    stopWatching,
    stopSharing,
    viewerVolume,
    isViewerMuted,
    setViewerVolume,
    setIsViewerMuted,
  } = useScreenShareStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  const stream = isLocal ? localStream : (viewingShare?.stream ?? null);
  const name = isLocal ? 'Senin ekranın' : share.displayName;
  // Drawn on the shared screen, our own stream would contain itself again and again.
  const isPreviewHidden = isLocal && stream !== null && showsWholeScreen(stream);

  const { isRecording, isSaving, recordingTargetName, durationSeconds } = useRecordingStore();
  const isRecordingThis = isRecording && recordingTargetName === name;

  const { isDucked, effectiveVolume } = useScreenShareViewerDucking({
    videoRef,
    userVolume: viewerVolume,
    isMuted: isViewerMuted,
    isLocal,
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !stream) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    // Your own stream would play your computer's sound back to you
    video.muted = isLocal || isViewerMuted || effectiveVolume === 0;
    if (!isLocal) video.volume = isViewerMuted ? 0 : effectiveVolume;
    void video.play().catch((err: unknown) => console.warn('Stream did not start:', err));
  }, [stream, isLocal, isViewerMuted, effectiveVolume]);

  useEffect(() => {
    const update = (): void =>
      setIsFullscreen(hostDocument.fullscreenElement === containerRef.current);
    hostDocument.addEventListener('fullscreenchange', update);
    return () => hostDocument.removeEventListener('fullscreenchange', update);
  }, [hostDocument]);

  const toggleFullscreen = (): void => {
    if (hostDocument.fullscreenElement) void hostDocument.exitFullscreen();
    else void containerRef.current?.requestFullscreen();
  };

  useEscapeClose(isFullscreen, () => {
    if (hostDocument.fullscreenElement) void hostDocument.exitFullscreen();
  });

  const close = (): void => {
    if (isLocal) void stopSharing(channelId);
    else stopWatching();
  };

  const menuItems: MenuItems = [
    !isLocal && {
      type: 'slider',
      label: 'Yayın sesi',
      value: isViewerMuted ? 0 : Math.round(viewerVolume * 100),
      max: 100,
      onChange: (value) => {
        setViewerVolume(value / 100);
        setIsViewerMuted(false);
      },
    },
    !isLocal && {
      label: isViewerMuted ? 'Yayın sesini aç' : 'Yayını sustur',
      icon: isViewerMuted ? Volume2 : VolumeX,
      onSelect: () => setIsViewerMuted(!isViewerMuted),
    },
    { type: 'separator' },
    stream && {
      label: isRecordingThis ? 'Kaydı bitir' : 'Yayını kaydet',
      icon: isRecordingThis ? Square : Circle,
      isDisabled: isSaving || (isRecording && !isRecordingThis),
      onSelect: () => {
        if (isRecordingThis) void screenRecorderService.stopRecording();
        else screenRecorderService.startRecording(stream, name);
      },
    },
    { type: 'separator' },
    {
      label: isFullscreen ? 'Tam ekrandan çık' : 'Tam ekran',
      icon: isFullscreen ? Minimize2 : Maximize2,
      onSelect: toggleFullscreen,
    },
    !isLocal && {
      label: isStreamDetached ? 'Yerine tak' : 'Ayrı pencereye al',
      icon: isStreamDetached ? PanelTop : ExternalLink,
      onSelect: () => togglePanel('stream'),
    },
    {
      label: isLocal ? 'Yayını durdur' : 'İzlemeyi bırak',
      icon: isLocal ? MonitorOff : EyeOff,
      isDanger: true,
      onSelect: close,
    },
  ];

  return (
    <div
      ref={containerRef}
      data-stream-tile
      onDoubleClick={toggleFullscreen}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuPosition({ x: e.clientX, y: e.clientY });
      }}
      className={`group relative flex h-full w-full items-center justify-center overflow-hidden bg-black ${
        isFullscreen || isStreamDetached ? '' : 'rounded-2xl'
      }`}
    >
      {isPreviewHidden ? (
        <div data-own-stream className="flex flex-col items-center gap-2 text-center">
          <Monitor className="h-8 w-8 text-accent-soft" />
          <span className="text-sm font-semibold text-white">Yayındasın</span>
          <span className="text-xs text-fg-soft">Ekranın paylaşılıyor</span>
        </div>
      ) : stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-3 text-xs text-fg-soft">
          {isLocal ? (
            <Monitor className="h-8 w-8" />
          ) : (
            <Loader2 className="h-8 w-8 animate-spin text-accent-soft" />
          )}
          <span>{isLocal ? 'Yayın hazırlanıyor…' : `${name} yayınına bağlanılıyor…`}</span>
        </div>
      )}

      <div className="absolute left-2.5 top-5 z-30 flex items-center gap-1.5">
        {!isFullscreen && (
          <div className={`${LIVE_BADGE} opacity-0 transition-opacity group-hover:opacity-100`}>
            <Radio className="h-3 w-3" />
            <span>{name}</span>
          </div>
        )}
        {stream && (
          <StreamQuality
            videoRef={videoRef}
            track={isPreviewHidden ? stream.getVideoTracks()[0] : undefined}
          />
        )}
        {isRecordingThis && (
          <div className="rounded-full bg-black/70 px-2 py-0.5 text-[12px] font-semibold text-rose-300">
            {isSaving ? 'Kaydediliyor…' : `Kayıt ${formatRecordingDuration(durationSeconds)}`}
          </div>
        )}
        {isDucked && (
          <div
            className="rounded-full bg-black/70 px-2 py-0.5 text-[12px] text-amber-300"
            title="Konuştuğun için, sesin yankılanmasın diye yayın kısıldı"
          >
            Yankı koruması
          </div>
        )}
      </div>

      {!isFullscreen && (
        <div className="absolute right-2.5 top-5 z-30 flex gap-1.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <button
            type="button"
            onClick={toggleFullscreen}
            className={CORNER_BUTTON}
            title="Tam ekran"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={close}
            className={CORNER_BUTTON}
            title={isLocal ? 'Yayını durdur' : 'İzlemeyi bırak'}
          >
            {isLocal ? <MonitorOff className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
        </div>
      )}

      {!isLocal && !isFullscreen && !isStreamDetached && <PanelDockStrip id="stream" />}

      {menuPosition && (
        <ContextMenu
          title={name}
          position={menuPosition}
          items={menuItems}
          onClose={() => setMenuPosition(null)}
        />
      )}
    </div>
  );
};

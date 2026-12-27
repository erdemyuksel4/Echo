import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  X,
  Radio,
  Loader2,
  Circle,
  Square,
  Pen,
  MousePointer2,
} from 'lucide-react';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useRecordingStore, formatRecordingDuration } from '../stores/useRecordingStore';
import { useAnnotationStore } from '../stores/useAnnotationStore';
import { useRemoteControlStore } from '../stores/useRemoteControlStore';
import { screenRecorderService } from '../services/screenRecorder';
import { wsService } from '../services/websocket';
import { useScreenShareViewerDucking } from '../hooks/useScreenShareViewerDucking';
import { ScreenAnnotationOverlay } from './ScreenAnnotationOverlay';
import { RemoteControlOverlay } from './RemoteControlOverlay';

export const ScreenShareViewer: React.FC = () => {
  const {
    viewingShare,
    isModalViewerOpen,
    closeModalViewer,
    viewerVolume,
    isViewerMuted,
    setViewerVolume,
    setIsViewerMuted,
  } = useScreenShareStore();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { isRecording, isSaving, recordingTargetName, durationSeconds } = useRecordingStore();
  const isDrawingOpen = useAnnotationStore((s) => s.isDrawingOpen);
  const isThisRecording = isRecording && recordingTargetName === viewingShare?.displayName;

  const { isControlling, controllingStreamUserId } = useRemoteControlStore();
  const isControllingThis = isControlling && controllingStreamUserId === viewingShare?.userId;

  const { isDucked, effectiveVolume } = useScreenShareViewerDucking({
    videoRef,
    userVolume: viewerVolume,
    isMuted: isViewerMuted,
    isLocal: false,
  });

  const attachVideo = (el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && viewingShare?.stream) {
      if (el.srcObject !== viewingShare.stream) {
        el.srcObject = viewingShare.stream;
      }
      el.muted = isViewerMuted || effectiveVolume === 0;
      el.volume = isViewerMuted ? 0 : effectiveVolume;
      void el.play().catch((err) => console.warn('Autoplay error:', err));
    }
  };

  useEffect(() => {
    if (videoRef.current && viewingShare?.stream) {
      if (videoRef.current.srcObject !== viewingShare.stream) {
        videoRef.current.srcObject = viewingShare.stream;
      }
      videoRef.current.muted = isViewerMuted || effectiveVolume === 0;
      videoRef.current.volume = isViewerMuted ? 0 : effectiveVolume;
      void videoRef.current.play().catch((err) => console.warn('Autoplay error:', err));
    }
  }, [viewingShare?.stream, isViewerMuted, effectiveVolume]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const handleMouseMove = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isFullscreen) {
        setShowControls(false);
      }
    }, 2500);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  if (!viewingShare || !isModalViewerOpen) return null;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className={`fixed inset-0 z-50 flex flex-col bg-black/60 select-none ${
        isFullscreen ? 'p-0' : 'p-4 sm:p-8'
      }`}
    >
      <div
        className={`relative flex flex-1 flex-col overflow-hidden bg-black ${
          isFullscreen ? 'rounded-none' : 'rounded-3xl shadow-panel'
        }`}
      >
        {/* Stream Video Element */}
        <div className="relative flex-1 flex items-center justify-center overflow-hidden">
          {viewingShare.isLoading ? (
            <div className="flex flex-col items-center justify-center gap-3 text-fg-mute">
              <Loader2 className="h-10 w-10 animate-spin text-accent-soft" />
              <span className="text-sm font-medium">
                {viewingShare.displayName} kullanıcısının yayınına bağlanılıyor...
              </span>
            </div>
          ) : (
            <>
              <video
                ref={attachVideo}
                autoPlay
                playsInline
                className="h-full w-full object-contain"
              />
              <ScreenAnnotationOverlay
                channelId={useScreenShareStore.getState().activeShares[0]?.channelId || ''}
                streamUserId={viewingShare.userId}
                isLocal={false}
              />
              <RemoteControlOverlay
                channelId={useScreenShareStore.getState().activeShares[0]?.channelId || ''}
                streamUserId={viewingShare.userId}
                isLocal={false}
              />
            </>
          )}
        </div>

        {/* Floating Top Bar (Controls) */}
        <div
          className={`absolute top-0 inset-x-0 flex items-center justify-between p-4 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-200 ${
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 rounded-full bg-rose-600 px-2 py-0.5 text-[12px] font-semibold text-white shadow">
              <Radio className="h-3 w-3 animate-pulse" />
              <span>CANLI</span>
            </div>
            {isThisRecording && (
              <div className="flex items-center gap-1.5 rounded-md bg-rose-700/90 text-white px-2.5 py-0.5 text-[12px] font-mono font-semibold shadow border border-rose-500 animate-pulse">
                <span className="h-2 w-2 rounded-full bg-white" />
                <span>REC {formatRecordingDuration(durationSeconds)}</span>
              </div>
            )}
            <span className="text-sm font-semibold text-white drop-shadow">
              {viewingShare.displayName}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Screen Stream Recording Button */}
            {viewingShare.stream &&
              (isThisRecording ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void screenRecorderService.stopRecording()}
                  className="flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-semibold shadow transition cursor-pointer"
                  title="Kaydı Durdur ve Bilgisayarına Kaydet"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Square className="h-4 w-4 fill-current" />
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
                  onClick={() =>
                    screenRecorderService.startRecording(
                      viewingShare.stream!,
                      viewingShare.displayName,
                    )
                  }
                  className="flex items-center gap-1.5 rounded-xl bg-panel hover:bg-raised text-fg hover:text-white px-3 py-1.5 text-xs font-semibold border border-line shadow transition disabled:opacity-40 cursor-pointer"
                  title={
                    isRecording
                      ? 'Şu anda başka bir kayıt yapılıyor'
                      : 'Bu yayını bilgisayarına kaydet (.webm)'
                  }
                >
                  <Circle className="h-3.5 w-3.5 text-rose-500 fill-rose-500" />
                  <span>Kaydet</span>
                </button>
              ))}

            {/* Screen Annotation / Drawing Tool Toggle */}
            {viewingShare.stream && (
              <button
                type="button"
                onClick={() => useAnnotationStore.getState().toggleDrawingOpen()}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border shadow transition cursor-pointer ${
                  isDrawingOpen
                    ? 'bg-accent text-white border-accent shadow-accent/20'
                    : 'bg-panel hover:bg-raised text-fg hover:text-white border-line'
                }`}
                title={isDrawingOpen ? 'Çizim Aracını Kapat' : 'Ekrana Çizim Yap'}
              >
                <Pen className="h-4 w-4" />
                <span>Çizim</span>
              </button>
            )}

            {/* Remote Control Button for Viewers */}
            {viewingShare.stream &&
              (isControllingThis ? (
                <button
                  type="button"
                  onClick={() => {
                    const chId = useScreenShareStore.getState().activeShares[0]?.channelId || '';
                    wsService.sendRemoteControlStop(chId, viewingShare.userId);
                    useRemoteControlStore.getState().reset();
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-semibold shadow transition cursor-pointer"
                  title="Uzaktan Kontrolü Bırak (veya ESC)"
                >
                  <MousePointer2 className="h-4 w-4" />
                  <span>Kontrolü Bırak</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const chId = useScreenShareStore.getState().activeShares[0]?.channelId || '';
                    wsService.sendRemoteControlRequest(chId, viewingShare.userId);
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-panel hover:bg-raised text-fg hover:text-white px-3 py-1.5 text-xs font-semibold border border-line shadow transition cursor-pointer"
                  title="Yayıncının bilgisayarını kontrol etmek için izin iste"
                >
                  <MousePointer2 className="h-4 w-4 text-accent-soft" />
                  <span>Kontrol İste</span>
                </button>
              ))}

            {/* Audio Volume Slider */}
            <div className="flex items-center gap-2 rounded-xl bg-panel px-3 py-1.5 border border-line shadow">
              <button
                type="button"
                onClick={() => setIsViewerMuted(!isViewerMuted)}
                className="text-fg-soft hover:text-white transition"
                title={isViewerMuted ? 'Yayın Sesini Aç' : 'Yayın Sesini Sustur'}
              >
                {isViewerMuted || viewerVolume === 0 ? (
                  <VolumeX className="h-4 w-4 text-rose-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-fg" />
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
                className="w-20 accent-accent-hi cursor-pointer"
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

            {/* Fullscreen Toggle */}
            <button
              onClick={toggleFullscreen}
              className="rounded-xl bg-panel p-2 text-fg-soft hover:text-white border border-line shadow transition"
              title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            {/* Close / Leave Stream Button */}
            <button
              onClick={closeModalViewer}
              className="rounded-xl bg-card p-2 text-fg-soft hover:text-white border border-line shadow transition"
              title="Pencereyi Kapat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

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
} from 'lucide-react';
import { UserAudioState } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { webrtcService } from '../services/webrtc';
import { ScreenSourcePickerModal } from './ScreenSourcePickerModal';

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

        {/* Media Stream Action Row (Camera & Screen Share) */}
        <div className="grid grid-cols-2 gap-1.5 mb-2">
          {/* Camera Button */}
          <button
            onClick={handleToggleCamera}
            disabled={isTogglingCamera}
            className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-colors ${
              isCameraActive
                ? 'bg-emerald-600 text-white'
                : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
            }`}
            title={isCameraActive ? 'Kamerayı Kapat' : 'Kamera Aç'}
          >
            {isCameraActive ? (
              <Video className="h-3.5 w-3.5 text-white" />
            ) : (
              <VideoOff className="h-3.5 w-3.5 text-fg-mute" />
            )}
            <span>{isCameraActive ? 'Kamera Açık' : 'Kamera'}</span>
          </button>

          {/* Screen Share Button */}
          {isSharing ? (
            <div className="flex items-center justify-between rounded-lg bg-accent/25 border border-accent/30 px-2 py-1">
              <span className="text-[12px] font-semibold text-accent-soft truncate">
                {viewerCount > 0 ? `${viewerCount} izleyici` : 'Canlı'}
              </span>
              <button
                onClick={() => currentChannelId && void stopSharing(currentChannelId)}
                className="rounded p-1 text-rose-400 hover:bg-rose-500/20 hover:text-rose-300 transition shrink-0"
                title="Yayını Durdur"
              >
                <MonitorOff className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setShowSourcePicker(true)}
              className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-card px-2 py-2 text-xs font-semibold text-fg-soft transition-colors hover:bg-raised hover:text-white"
              title="Ekran Paylaş"
            >
              <Monitor className="h-3.5 w-3.5 text-fg-mute" />
              <span>Ekran Paylaş</span>
            </button>
          )}
        </div>

        {/* Audio control buttons row */}
        <div className="grid grid-cols-2 gap-1.5">
          {/* Mute button */}
          {(() => {
            const isMuted =
              audioState === UserAudioState.MUTED || audioState === UserAudioState.DEAFENED;
            return (
              <button
                onClick={() => webrtcService.toggleMute()}
                className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-colors ${
                  isMuted
                    ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                    : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
                }`}
                title={isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
              >
                {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                <span>{isMuted ? 'Susturuldu' : 'Sustur'}</span>
              </button>
            );
          })()}

          {/* Deafen button */}
          {(() => {
            const isDeafened = audioState === UserAudioState.DEAFENED;
            return (
              <button
                onClick={() => webrtcService.toggleDeafen()}
                className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-semibold transition-colors ${
                  isDeafened
                    ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                    : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
                }`}
                title={isDeafened ? 'Sağırlaştırmayı Kaldır' : 'Sağırlaştır'}
              >
                {isDeafened ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Headphones className="h-3.5 w-3.5" />
                )}
                <span>{isDeafened ? 'Sağır' : 'Kulaklık'}</span>
              </button>
            );
          })()}
        </div>
      </div>

      <ScreenSourcePickerModal
        isOpen={showSourcePicker}
        onClose={() => setShowSourcePicker(false)}
      />
    </>
  );
};

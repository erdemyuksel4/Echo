import React, { useState, useEffect, useRef } from 'react';
import {
  CircleUser,
  Volume2,
  Bell,
  Palette,
  Shield,
  X,
  Mic,
  Headphones,
  Play,
  Square,
  Keyboard,
  Sliders,
  Laptop,
  Video,
  Info,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Cpu,
  Layers,
  Sparkles,
  Radio,
  Smartphone,
  PictureInPicture2,
  type LucideIcon,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Check,
} from 'lucide-react';
import { soundService } from '../services/sound';
import {
  webrtcService,
  type AudioProcessingSettings,
  type NoiseSuppressionMode,
} from '../services/webrtc';
import { useEscapeClose } from '../hooks/useEscapeClose';
import type { SettingsTab } from '../stores/useOverlayStore';
import appIconUrl from '../../../../resources/icon.svg';
import { VoiceSoundSettings } from './VoiceSoundSettings';
import { ThemeSettings } from './ThemeSettings';
import { SoundSettings } from './SoundSettings';
import { ShortcutSettings } from './overlay/ShortcutSettings';
import { OverlaySettings } from './overlay/OverlaySettings';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useAuthStore } from '../stores/useAuthStore';
import { deviceLinkService } from '../services/deviceLinkService';
import type { DeviceLinkClaimResponse } from '@echo/shared';

type AppInfo = Awaited<ReturnType<NonNullable<typeof window.echoApi>['getAppInfo']>>;

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
}

const SETTINGS_TABS: { id: SettingsTab; label: string; icon: LucideIcon }[] = [
  { id: 'voice', label: 'Ses', icon: Mic },
  { id: 'profile', label: 'Profil', icon: CircleUser },
  { id: 'shortcuts', label: 'Kısayollar', icon: Keyboard },
  { id: 'overlay', label: 'Widget', icon: PictureInPicture2 },
  { id: 'appearance', label: 'Görünüm', icon: Palette },
  { id: 'notifications', label: 'Bildirimler', icon: Bell },
  { id: 'devices', label: 'Cihazlar', icon: Smartphone },
  { id: 'about', label: 'Hakkında', icon: Info },
];

export const SettingsModal: React.FC<Props> = ({ isOpen, onClose, initialTab = 'voice' }) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

  // Device Link State
  const { identity } = useAuthStore();
  const [deviceLinkCode, setDeviceLinkCode] = useState('');
  const [claimData, setClaimData] = useState<DeviceLinkClaimResponse | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [approveLoading, setApproveLoading] = useState(false);
  const [linkSuccessMessage, setLinkSuccessMessage] = useState<string | null>(null);

  const [soundEnabled, setSoundEnabled] = useState(soundService.isEnabled());
  const [notifEnabled, setNotifEnabled] = useState(() => {
    try {
      const stored = localStorage.getItem('echo_notifications_enabled');
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });

  const [audioProcessing, setAudioProcessing] = useState<AudioProcessingSettings>(() =>
    webrtcService.getAudioProcessingSettings(),
  );

  const handleNoiseSuppressionModeChange = (mode: NoiseSuppressionMode) => {
    const updated: AudioProcessingSettings = {
      ...audioProcessing,
      noiseSuppressionMode: mode,
    };
    setAudioProcessing(updated);
    void webrtcService.updateAudioProcessingSettings({ noiseSuppressionMode: mode });
  };

  const handleAudioProcessingToggle = (key: 'echoCancellation' | 'autoGainControl') => {
    const updated: AudioProcessingSettings = {
      ...audioProcessing,
      [key]: !audioProcessing[key],
    };
    setAudioProcessing(updated);
    void webrtcService.updateAudioProcessingSettings({ [key]: updated[key] });
  };

  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedInputId, setSelectedInputId] = useState<string>(
    webrtcService.getInputDeviceId() || '',
  );
  const [selectedOutputId, setSelectedOutputId] = useState<string>(
    webrtcService.getOutputDeviceId() || '',
  );
  const [outputVolume, setOutputVolume] = useState<number>(
    Math.round(webrtcService.getOutputVolume() * 100),
  );

  const [isTestingMic, setIsTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [loopbackEnabled, setLoopbackEnabled] = useState(true);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>(
    webrtcService.getVideoDeviceId() || '',
  );
  const [isTestingCamera, setIsTestingCamera] = useState(false);
  const testVideoRef = useRef<HTMLVideoElement | null>(null);

  const { inputMode, pttKeyDisplay, pttReleaseDelay, setInputMode, setPttReleaseDelay } =
    useVoiceStore();

  const [isRecordingPttKey, setIsRecordingPttKey] = useState(false);
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      if (window.echoApi?.getAppInfo) {
        void window.echoApi.getAppInfo().then((info) => {
          setAppInfo(info);
        });
      }
      if (window.echoApi?.getLoginItemSettings) {
        void window.echoApi.getLoginItemSettings().then((settings) => {
          setAutoStartEnabled(Boolean(settings?.openAtLogin));
        });
      }
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen || !window.echoApi?.onUpdateStatus) return;
    const cleanup = window.echoApi.onUpdateStatus((data) => {
      setIsCheckingUpdate(false);
      if (data.status === 'checking') {
        setUpdateStatus('Güncellemeler denetleniyor...');
      } else if (data.status === 'not-available') {
        setUpdateStatus('En güncel sürümü kullanıyorsunuz.');
      } else if (data.status === 'available') {
        setUpdateStatus(`Yeni sürüm bulundu (v${data.version || ''}), otomatik indiriliyor...`);
      } else if (data.status === 'downloaded') {
        setUpdateStatus(`Güncelleme indirildi (v${data.version || ''}), yeniden başlatılıyor...`);
      } else if (data.status === 'error') {
        setUpdateStatus(`Güncelleme kontrolü: ${data.error || 'Bağlantı hatası'}`);
      }
    });
    return cleanup;
  }, [isOpen]);

  useEffect(() => {
    if (!isRecordingPttKey) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      let display = e.key.toUpperCase();
      if (e.code.startsWith('Key')) {
        display = e.code.replace('Key', '');
      } else if (e.code === 'Space') {
        display = 'Boşluk (Space)';
      } else if (e.code === 'ControlRight') {
        display = 'Sağ Ctrl';
      } else if (e.code === 'ControlLeft') {
        display = 'Sol Ctrl';
      } else if (e.code === 'AltRight') {
        display = 'Sağ Alt';
      } else if (e.code === 'AltLeft') {
        display = 'Sol Alt';
      } else if (e.code === 'ShiftRight') {
        display = 'Sağ Shift';
      } else if (e.code === 'ShiftLeft') {
        display = 'Sol Shift';
      } else if (e.code === 'CapsLock') {
        display = 'Caps Lock';
      }

      useVoiceStore.getState().setPttKey(e.code, display);
      setIsRecordingPttKey(false);
    };

    window.addEventListener('keydown', handleKeyDown, { once: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isRecordingPttKey]);

  useEffect(() => {
    if (isOpen) {
      setAudioProcessing(webrtcService.getAudioProcessingSettings());
      void webrtcService.getAudioDevices().then(({ inputs, outputs }) => {
        setInputDevices(inputs);
        setOutputDevices(outputs);
        setSelectedInputId(
          (prev) =>
            prev ||
            webrtcService.getInputDeviceId() ||
            (inputs.length > 0 ? inputs[0]!.deviceId : ''),
        );
        setSelectedOutputId(
          (prev) =>
            prev ||
            webrtcService.getOutputDeviceId() ||
            (outputs.length > 0 ? outputs[0]!.deviceId : ''),
        );
      });
      void webrtcService.getVideoDevices().then((videos) => {
        setVideoDevices(videos);
        setSelectedVideoId((prev) => prev || (videos.length > 0 ? videos[0]!.deviceId : ''));
      });
    } else {
      setIsTestingMic(false);
      setMicLevel(0);
      setIsTestingCamera(false);
      setIsRecordingPttKey(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isTestingMic) {
      const cleanup = webrtcService.testMicrophone((level) => {
        setMicLevel(level);
      }, loopbackEnabled);
      return () => {
        cleanup();
      };
    } else {
      setMicLevel(0);
      return undefined;
    }
    // Switching the playback restarts the test, because it needs a different microphone setup
  }, [isTestingMic, loopbackEnabled]);

  useEffect(() => {
    if (isTestingCamera && testVideoRef.current) {
      const cleanup = webrtcService.testCamera(testVideoRef.current);
      return () => {
        cleanup();
      };
    }
    return undefined;
  }, [isTestingCamera]);

  const handleVideoDeviceChange = async (deviceId: string) => {
    setSelectedVideoId(deviceId);
    await webrtcService.setVideoDevice(deviceId);
    if (isTestingCamera && testVideoRef.current) {
      setIsTestingCamera(false);
      setTimeout(() => setIsTestingCamera(true), 50);
    }
  };

  useEscapeClose(isOpen, onClose);

  if (!isOpen) return null;

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    soundService.setEnabled(next);
    if (next) soundService.playNotification();
  };

  const handleToggleNotif = () => {
    const next = !notifEnabled;
    setNotifEnabled(next);
    try {
      localStorage.setItem('echo_notifications_enabled', String(next));
    } catch {
      // Ignore
    }
  };

  const handleToggleAutoStart = async () => {
    const next = !autoStartEnabled;
    setAutoStartEnabled(next);
    if (window.echoApi?.setLoginItemSettings) {
      await window.echoApi.setLoginItemSettings(next);
    }
  };

  const handleInputChange = (deviceId: string) => {
    setSelectedInputId(deviceId);
    void webrtcService.setInputDevice(deviceId);
  };

  const handleOutputChange = (deviceId: string) => {
    setSelectedOutputId(deviceId);
    void webrtcService.setOutputDevice(deviceId);
  };

  const handleVolumeChange = (volPercent: number) => {
    setOutputVolume(volPercent);
    webrtcService.setOutputVolume(volPercent / 100);
  };

  const handleTestSound = () => {
    soundService.playNotification();
  };

  const handleCheckUpdates = async () => {
    setIsCheckingUpdate(true);
    setUpdateStatus('Güncellemeler denetleniyor...');
    try {
      if (window.echoApi?.checkForUpdates) {
        await window.echoApi.checkForUpdates();
        setTimeout(() => {
          setIsCheckingUpdate(false);
          setUpdateStatus((prev) =>
            prev === 'Güncellemeler denetleniyor...'
              ? 'Echo güncel. En son sürümü kullanıyorsunuz.'
              : prev,
          );
        }, 2500);
      } else {
        setIsCheckingUpdate(false);
        setUpdateStatus('Geliştirici modunda güncelleme denetlenemez.');
      }
    } catch {
      setIsCheckingUpdate(false);
      setUpdateStatus('Güncelleme denetlenirken bir hata oluştu.');
    }
  };

  const handleOpenGithub = () => {
    if (window.echoApi?.openExternal) {
      void window.echoApi.openExternal('https://github.com/erdemyuksel4/Echo');
    } else {
      window.open('https://github.com/erdemyuksel4/Echo', '_blank');
    }
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = deviceLinkCode.trim();
    if (!trimmed) return;

    setClaimLoading(true);
    setClaimError(null);
    setLinkSuccessMessage(null);
    try {
      const res = await deviceLinkService.claimCode(
        trimmed,
        identity?.displayName || 'Echo Masaüstü',
      );
      setClaimData(res);
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Kod doğrulanamadı');
    } finally {
      setClaimLoading(false);
    }
  };

  const handleApproveLink = async () => {
    if (!claimData) return;
    setApproveLoading(true);
    setClaimError(null);
    try {
      await deviceLinkService.approveSession(claimData.sessionId, claimData.targetTempPublicKeyHex);
      setLinkSuccessMessage(
        `✅ İzin verildi! ${claimData.targetDeviceInfo} cihazı hesabınıza başarıyla bağlandı.`,
      );
      setClaimData(null);
      setDeviceLinkCode('');
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'İzin verilirken hata oluştu');
    } finally {
      setApproveLoading(false);
    }
  };

  const handleRejectLink = async () => {
    if (!claimData) return;
    try {
      await deviceLinkService.rejectSession(claimData.sessionId);
    } catch {
      // ignore
    }
    setClaimData(null);
    setClaimError('Bağlantı isteği reddedildi.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 select-none ">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col panel">
        {/* Header with Navigation Tabs */}
        <div className="shrink-0 bg-ink px-5 pb-4 pt-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="panel-title">Ayarlar</h2>
            <button type="button" onClick={onClose} className="icon-button" title="Kapat">
              <X className="h-[18px] w-[18px]" />
            </button>
          </div>
          <div role="tablist" className="flex flex-wrap gap-1.5">
            {SETTINGS_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                onClick={() => setActiveTab(id)}
                className={`${activeTab === id ? 'pill-primary' : 'pill-quiet'} !gap-1 !px-2.5 !py-1.5`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Tab 1: Voice & Audio Settings */}
          {activeTab === 'shortcuts' && <ShortcutSettings />}

          {activeTab === 'overlay' && <OverlaySettings />}

          {activeTab === 'profile' && <VoiceSoundSettings />}

          {activeTab === 'appearance' && <ThemeSettings />}

          {activeTab === 'voice' && (
            <div>
              <div className="text-[12px] font-semibold text-fg-mute mb-3">
                Ses &amp; Donanım Ayarları
              </div>

              <div className="space-y-4">
                {/* Microphone Selection & Test */}
                <div className="rounded-xl border border-line bg-card p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
                      <Mic className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">Giriş Cihazı (Mikrofon)</h3>
                      <p className="text-xs text-fg-mute">Sesli sohbette kullanılacak mikrofon</p>
                    </div>
                  </div>

                  <select
                    value={selectedInputId}
                    onChange={(e) => handleInputChange(e.target.value)}
                    className="w-full rounded-lg bg-panel border border-line px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  >
                    {inputDevices.length === 0 ? (
                      <option value="">Varsayılan Sistem Mikrofonu</option>
                    ) : (
                      inputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Mikrofon ${idx + 1}`}
                        </option>
                      ))
                    )}
                  </select>

                  {/* Mic Test Button & Level Meter */}
                  <div className="pt-2 space-y-3 border-t border-line">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-semibold text-white">
                          Mikrofon Testi &amp; Ses Yansıtma
                        </span>
                        <p className="text-[12px] text-fg-mute">
                          Sesinizi konuşarak test edin ve gürültü engellemenin etkisini duyun
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsTestingMic(!isTestingMic)}
                        className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${
                          isTestingMic
                            ? 'bg-rose-600 text-white hover:bg-rose-500 shadow-rose-600/20'
                            : 'bg-accent text-white hover:bg-accent-hi shadow-accent/20'
                        }`}
                      >
                        {isTestingMic ? (
                          <>
                            <Square className="h-3.5 w-3.5 fill-current" />
                            <span>Testi Durdur</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span className="whitespace-nowrap">Mikrofonu Test Et</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Visual Live Volume Meter Bar */}
                    <div className="space-y-1">
                      <div className="h-3 w-full bg-raised rounded-full overflow-hidden border border-line p-0.5">
                        <div
                          className={`h-full rounded-full transition-all duration-75 ${
                            micLevel > 0.6
                              ? 'bg-rose-500'
                              : micLevel > 0.2
                                ? 'bg-emerald-400 shadow-sm shadow-emerald-400/50'
                                : 'bg-raised-hi'
                          }`}
                          style={{ width: `${Math.min(100, Math.round(micLevel * 100))}%` }}
                        />
                      </div>
                    </div>

                    {/* Loopback Toggle (Sesimi Bana Dinlet) */}
                    <div className="flex items-center justify-between rounded-lg bg-panel border border-line px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <Headphones className="h-4 w-4 text-accent-soft" />
                        <div>
                          <div className="text-xs font-medium text-fg">
                            Sesimi Bana Yansıt (Kulaklıkta Dinle)
                          </div>
                          <div className="text-[11px] text-fg-mute">
                            Mikrofona konuştuğunuzda filtrelenmiş sesiniz anında kulaklığınıza
                            yansıtılır
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLoopbackEnabled(!loopbackEnabled)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          loopbackEnabled ? 'bg-accent' : 'bg-raised-hi'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            loopbackEnabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {isTestingMic && (
                      <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/30 p-2.5 text-[12px] text-emerald-300 flex items-start gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse mt-1 shrink-0" />
                        <div>
                          <strong>Canlı Ses Testi Aktif:</strong>{' '}
                          {loopbackEnabled
                            ? 'Mikrofona konuşun; arka plan uğultularının ve klavye seslerinin aşağıdaki filtreler tarafından nasıl kesildiğini kendi kulaklığınızdan dinleyebilirsiniz.'
                            : 'Mikrofon seviyesi yeşil barda gösterilmektedir (ses yansıtma kapalı).'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Audio Processing & Noise Suppression */}
                <div className="rounded-xl border border-line bg-card p-4 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600/20 text-emerald-400">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">
                        Ses İşleme &amp; Gürültü Engelleme
                      </h3>
                      <p className="text-xs text-fg-mute">Arka plan gürültüsü ve yankı kontrolü</p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-1">
                    {/* Noise Suppression Mode (AI / Standard / Off) */}
                    <div className="rounded-lg bg-panel border border-line p-3 space-y-2.5">
                      <div>
                        <div className="text-xs font-semibold text-white">Gürültü Engelleme</div>
                        <div className="text-[12px] text-fg-mute">
                          {audioProcessing.noiseSuppressionMode === 'ai'
                            ? 'Yapay zeka (GTCRN) klavye, fan ve arka plan seslerini temizler.'
                            : audioProcessing.noiseSuppressionMode === 'standard'
                              ? 'Standart tarayıcı filtresi düşük CPU kullanımıyla arka plan uğultusunu azaltır.'
                              : 'Gürültü engelleme kapalı; mikrofon sesi ham olarak iletilir.'}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'ai', label: 'Yapay Zeka' },
                            { id: 'standard', label: 'Standart' },
                            { id: 'off', label: 'Kapalı' },
                          ] as const
                        ).map((opt) => {
                          const active = audioProcessing.noiseSuppressionMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleNoiseSuppressionModeChange(opt.id)}
                              className={`rounded-lg px-3 py-2 text-xs font-semibold border transition ${
                                active
                                  ? opt.id === 'ai'
                                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                                    : 'border-accent bg-accent/15 text-accent-soft'
                                  : 'border-line bg-card text-fg-mute hover:border-line hover:text-fg'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Echo Cancellation */}
                    <div className="flex items-center justify-between rounded-lg bg-panel border border-line p-3">
                      <div className="pr-4">
                        <div className="text-xs font-semibold text-white">
                          Yankı Engelleme (Echo Cancellation)
                        </div>
                        <div className="text-[12px] text-fg-mute">
                          Hoparlörden çıkan sesin mikrofona geri sekmesini önler
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAudioProcessingToggle('echoCancellation')}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          audioProcessing.echoCancellation ? 'bg-accent' : 'bg-raised-hi'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                            audioProcessing.echoCancellation ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Auto Gain Control (only active when AI denoise is off) */}
                    {audioProcessing.noiseSuppressionMode !== 'ai' && (
                      <div className="flex items-center justify-between rounded-lg bg-panel border border-line p-3">
                        <div className="pr-4">
                          <div className="text-xs font-semibold text-white">
                            Otomatik Ses Dengeleme (AGC)
                          </div>
                          <div className="text-[12px] text-fg-mute">
                            Mikrofon ses seviyesini otomatik dengeler
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAudioProcessingToggle('autoGainControl')}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                            audioProcessing.autoGainControl ? 'bg-accent' : 'bg-raised-hi'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                              audioProcessing.autoGainControl ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Output (Headphones / Speakers) & Volume */}
                <div className="rounded-xl border border-line bg-card p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-600/20 text-purple-400">
                      <Headphones className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">
                        Çıkış (Hoparlör &amp; Kulaklık)
                      </h3>
                      <p className="text-xs text-fg-mute">Gelen seslerin çalınacağı çıkış düzeyi</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleTestSound}
                      className="flex items-center gap-1.5 rounded-md bg-raised hover:bg-raised-hi px-3 py-1.5 text-xs font-semibold text-fg transition"
                      title="Hoparlörü test et"
                    >
                      <Play className="h-3 w-3 text-purple-400" />
                      <span>Sesi Test Et</span>
                    </button>
                  </div>

                  <select
                    value={selectedOutputId}
                    onChange={(e) => handleOutputChange(e.target.value)}
                    className="w-full rounded-lg bg-panel border border-line px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  >
                    {outputDevices.length === 0 ? (
                      <option value="">Varsayılan Sistem Hoparlörü</option>
                    ) : (
                      outputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Hoparlör ${idx + 1}`}
                        </option>
                      ))
                    )}
                  </select>

                  {/* Volume Slider */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-xs text-fg-mute">
                      <span>Ses Düzeyi</span>
                      <span className="font-mono text-fg font-semibold">{outputVolume}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={outputVolume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="w-full accent-accent-hi h-2 bg-raised rounded-lg cursor-pointer"
                    />
                  </div>
                </div>

                {/* Voice Transmission Mode (VAD vs PTT) */}
                <div className="rounded-xl border border-line bg-card p-4 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
                      <Sliders className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">Ses İletim Modu</h3>
                      <p className="text-xs text-fg-mute">
                        Sesinizin kanala nasıl aktarılacağını seçin
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('vad');
                        webrtcService.setInputMode('vad');
                      }}
                      className={`flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition ${
                        inputMode === 'vad'
                          ? 'border-accent bg-accent/25 text-white shadow-sm shadow-accent/10'
                          : 'border-line bg-panel text-fg-mute hover:border-line hover:text-fg-soft'
                      }`}
                    >
                      <span className="text-xs font-semibold">Ses Etkinliği (VAD)</span>
                      <span className="text-[12px] text-fg-mute">
                        Konuştuğunuzda otomatik algılanır
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInputMode('ptt');
                        webrtcService.setInputMode('ptt');
                      }}
                      className={`flex flex-col items-start gap-1 p-3 rounded-xl border text-left transition ${
                        inputMode === 'ptt'
                          ? 'border-accent bg-accent/25 text-white shadow-sm shadow-accent/10'
                          : 'border-line bg-panel text-fg-mute hover:border-line hover:text-fg-soft'
                      }`}
                    >
                      <span className="text-xs font-semibold">Bas-Konuş (Push-to-Talk)</span>
                      <span className="text-[12px] text-fg-mute">
                        Belirlenen tuşa basarak konuşun
                      </span>
                    </button>
                  </div>

                  {inputMode === 'ptt' && (
                    <div className="pt-3 space-y-3 border-t border-line ">
                      {/* Keybinding recorder */}
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs font-semibold text-white">Bas-Konuş Tuşu</div>
                          <div className="text-[12px] text-fg-mute">
                            Konuşmak için basılı tutacağınız tuş
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsRecordingPttKey(true)}
                          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-mono font-semibold transition border ${
                            isRecordingPttKey
                              ? 'border-amber-500 bg-amber-500/20 text-amber-300 animate-pulse'
                              : 'border-line bg-raised text-fg hover:border-accent hover:bg-raised-hi'
                          }`}
                        >
                          <Keyboard className="h-3.5 w-3.5 text-accent-soft" />
                          <span>{isRecordingPttKey ? 'Bir tuşa basın...' : pttKeyDisplay}</span>
                        </button>
                      </div>

                      {/* Release delay */}
                      <div className="space-y-1 pt-1">
                        <div className="flex justify-between text-xs text-fg-mute">
                          <span>Bırakma Gecikmesi</span>
                          <span className="font-mono text-fg font-semibold">
                            {pttReleaseDelay} ms
                          </span>
                        </div>
                        <input
                          type="range"
                          min="50"
                          max="1000"
                          step="50"
                          value={pttReleaseDelay}
                          onChange={(e) => setPttReleaseDelay(Number(e.target.value))}
                          className="w-full accent-accent-hi h-2 bg-raised rounded-lg cursor-pointer"
                        />
                        <p className="text-[11px] text-fg-faint">
                          Tuşu bıraktıktan sonra sesinizin ani kesilmemesi için beklenen süre.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Camera & Video Settings */}
                <div className="rounded-xl border border-line bg-card p-4 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600/20 text-emerald-400">
                      <Video className="h-5 w-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-semibold text-white">Kamera &amp; Video</h3>
                      <p className="text-xs text-fg-mute">
                        Kamera aygıtını seçin ve canlı ayna görüntünüzü test edin
                      </p>
                    </div>
                  </div>

                  {/* Webcam Selector */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-fg-soft">Kamera Aygıtı</label>
                    {videoDevices.length === 0 ? (
                      <div className="rounded-lg bg-panel border border-line px-3 py-2 text-xs text-fg-faint italic">
                        Algılanan kamera bulunamadı
                      </div>
                    ) : (
                      <select
                        value={selectedVideoId}
                        onChange={(e) => void handleVideoDeviceChange(e.target.value)}
                        className="w-full rounded-lg bg-panel border border-line px-3 py-2 text-xs text-fg focus:border-emerald-500 focus:outline-none"
                      >
                        {videoDevices.map((dev, idx) => (
                          <option key={dev.deviceId || idx} value={dev.deviceId}>
                            {dev.label || `Kamera ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {/* Camera Test Section */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-fg-soft">
                        Kamera Önizleme &amp; Ayna Testi
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTestingCamera((prev) => !prev)}
                        className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${
                          isTestingCamera
                            ? 'bg-rose-600 text-white hover:bg-rose-500'
                            : 'bg-emerald-600 text-white hover:bg-emerald-500'
                        }`}
                      >
                        {isTestingCamera ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Testi Durdur</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Kamerayı Test Et</span>
                          </>
                        )}
                      </button>
                    </div>

                    {isTestingCamera ? (
                      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-panel border border-emerald-500/50 shadow-inner flex items-center justify-center">
                        <video
                          ref={testVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover -scale-x-100"
                        />
                        <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-ink px-2 py-0.5 rounded-md border border-emerald-500/30 text-[12px] font-medium text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                          <span>Canlı Önizleme (480p24)</span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-line bg-panel p-4 text-center text-xs text-fg-faint">
                        Görüntünüzü kontrol etmek için yukarıdaki &quot;Kamerayı Test Et&quot;
                        düğmesine tıklayın.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Notification & Preferences */}
          {activeTab === 'notifications' && (
            <div>
              <div className="text-[12px] font-semibold text-fg-mute mb-3">
                Bildirim &amp; Tercihler
              </div>

              <div className="space-y-3">
                {/* Auto-Start Toggle */}
                <div className="flex items-center justify-between rounded-xl border border-line bg-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-600/20 text-sky-400">
                      <Laptop className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {appInfo?.platform === 'linux'
                          ? 'Sistemle Birlikte Başlat'
                          : 'Windows ile Birlikte Başlat'}
                      </h3>
                      <p className="text-xs text-fg-mute">
                        Bilgisayar açıldığında Echo otomatik başlasın
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleToggleAutoStart}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      autoStartEnabled ? 'bg-accent' : 'bg-raised-hi'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        autoStartEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Sound Toggle */}
                <div className="flex items-center justify-between rounded-xl border border-line bg-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/20 text-accent-soft">
                      <Volume2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">Bildirim Sesleri</h3>
                      <p className="text-xs text-fg-mute">
                        Mesaj, giriş, çıkış, yayın ve müzik sesleri
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleToggleSound}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      soundEnabled ? 'bg-accent' : 'bg-raised-hi'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        soundEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {soundEnabled && <SoundSettings />}

                {/* Desktop Notification Toggle */}
                <div className="flex items-center justify-between rounded-xl border border-line bg-card p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-600/20 text-emerald-400">
                      <Bell className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">Masaüstü Bildirimleri</h3>
                      <p className="text-xs text-fg-mute">Sistem bildirimleri gönder</p>
                    </div>
                  </div>
                  <button
                    onClick={handleToggleNotif}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      notifEnabled ? 'bg-accent' : 'bg-raised-hi'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        notifEnabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Privacy Note */}
                <div className="flex items-start gap-3 rounded-xl border border-line bg-card p-4 text-xs text-fg-mute">
                  <Shield className="h-5 w-5 text-accent-soft flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-fg-soft">
                      Gizlilik &amp; Sistem Tepsisi:{' '}
                    </span>
                    Pencereyi kapattığınızda Echo arka planda sistem tepsisinde çalışmaya devam eder
                    ve sesli bağlantınızı koparmadan arka planda tutar.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: About Echo */}
          {activeTab === 'about' && (
            <div className="space-y-5 ">
              {/* Hero Banner */}
              <div className="relative overflow-hidden rounded-2xl border border-accent/25 bg-gradient-to-br from-accent/25 via-panel to-ink p-5 shadow-lg">
                <div className="relative z-10 flex items-center gap-4">
                  <img src={appIconUrl} alt="" className="h-14 w-14" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold tracking-tight text-white">Echo</h3>
                      <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs font-mono font-semibold text-accent-soft border border-accent/30">
                        v{appInfo?.appVersion || '0.1.0'}
                      </span>
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Canlı
                      </span>
                    </div>
                    <p className="text-xs text-fg-mute mt-1 line-clamp-2">
                      Güvenli, hafif, modern ve P2P mesh mimarili yeni nesil sesli/yazılı iletişim
                      platformu.
                    </p>
                  </div>
                </div>
              </div>

              {/* Version & Environment Details */}
              <div>
                <div className="text-[12px] font-semibold text-fg-mute mb-2.5">
                  Sürüm &amp; Çalışma Ortamı
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-line bg-card p-3 space-y-1">
                    <div className="text-[11px] font-medium text-fg-mute flex items-center gap-1.5">
                      <Layers className="h-3 w-3 text-accent-soft" />
                      <span>Protokol Sürümü</span>
                    </div>
                    <div className="font-mono text-xs font-semibold text-white">
                      Protokol v{appInfo?.protocolVersion || 1}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-card p-3 space-y-1">
                    <div className="text-[11px] font-medium text-fg-mute flex items-center gap-1.5">
                      <Cpu className="h-3 w-3 text-emerald-400" />
                      <span>İşletim Sistemi &amp; Mimari</span>
                    </div>
                    <div className="font-mono text-xs font-semibold text-white">
                      {appInfo?.platform === 'win32'
                        ? 'Windows'
                        : appInfo?.platform === 'linux'
                          ? 'Linux'
                          : appInfo?.platform || 'Bilinmiyor'}{' '}
                      ({appInfo?.arch || 'x64'})
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-card p-3 space-y-1">
                    <div className="text-[11px] font-medium text-fg-mute">Electron Çekirdeği</div>
                    <div className="font-mono text-xs font-semibold text-fg">
                      v{appInfo?.electronVersion || '34.x'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-line bg-card p-3 space-y-1">
                    <div className="text-[11px] font-medium text-fg-mute">
                      Chromium &amp; Node.js
                    </div>
                    <div className="font-mono text-xs font-semibold text-fg truncate">
                      Chrome {appInfo?.chromeVersion?.split('.')[0] || '132'} / Node{' '}
                      {appInfo?.nodeVersion || '20.x'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Architectural Principles */}
              <div>
                <div className="text-[12px] font-semibold text-fg-mute mb-2.5">
                  Mimari &amp; Güvenlik
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-start gap-2.5 rounded-xl border border-line bg-card p-3">
                    <ShieldCheck className="h-4 w-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-fg">Ed25519 Kimlik</div>
                      <div className="text-[12px] text-fg-mute mt-0.5">
                        Şifre yok, cihazda şifrelenen özel anahtar.
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-xl border border-line bg-card p-3">
                    <Radio className="h-4 w-4 text-accent-soft flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-fg">P2P WebRTC Mesh</div>
                      <div className="text-[12px] text-fg-mute mt-0.5">
                        Eşler arası doğrudan şifreli ses &amp; görüntü.
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-xl border border-line bg-card p-3">
                    <CheckCircle2 className="h-4 w-4 text-sky-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-fg">Sıfır Telemetri</div>
                      <div className="text-[12px] text-fg-mute mt-0.5">
                        Hiçbir kullanıcı takibi ve reklam içermez.
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 rounded-xl border border-line bg-card p-3">
                    <Layers className="h-4 w-4 text-purple-400 flex-shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-fg">Cloudflare DO</div>
                      <div className="text-[12px] text-fg-mute mt-0.5">
                        Sunucusuz SQLite &amp; WebSocket Hibernation.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Updates Section */}
              <div className="rounded-xl border border-line bg-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Yazılım Güncellemeleri</h4>
                    <p className="text-xs text-fg-mute">Otomatik arka plan güncellemeleri</p>
                  </div>
                  <button
                    type="button"
                    disabled={isCheckingUpdate}
                    onClick={handleCheckUpdates}
                    className="flex items-center gap-1.5 rounded-full bg-accent hover:bg-accent-hi disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white transition"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                    />
                    <span>{isCheckingUpdate ? 'Denetleniyor...' : 'Güncellemeleri Denetle'}</span>
                  </button>
                </div>

                {updateStatus && (
                  <div className="rounded-lg bg-panel border border-line p-2.5 text-xs text-fg-soft flex items-center gap-2">
                    <Info className="h-4 w-4 text-accent-soft flex-shrink-0" />
                    <span>{updateStatus}</span>
                  </div>
                )}
              </div>

              {/* Open Source & Links Footer */}
              <div className="flex items-center justify-between rounded-xl border border-line bg-card px-4 py-3 text-xs">
                <div className="text-fg-mute">Echo açık kaynaklı bir yazılımdır (MIT Lisansı).</div>
                <button
                  type="button"
                  onClick={handleOpenGithub}
                  className="flex items-center gap-1 text-accent-soft hover:text-accent-soft transition font-medium"
                >
                  <span>GitHub</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Tab 3: Devices & Linking */}
          {activeTab === 'devices' && (
            <div className="space-y-6 ">
              <div>
                <div className="text-[12px] font-semibold text-fg-mute mb-1">
                  Cihaz Eşleme &amp; Oturum Aktarımı
                </div>
                <p className="text-xs text-fg-mute">
                  Echo&apos;yu başka bir bilgisayarda veya telefonda aynı hesabınızla kullanmak için
                  diğer cihazın ekranındaki kodu girin.
                </p>
              </div>

              {linkSuccessMessage && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-300 flex items-start gap-3">
                  <Check className="h-5 w-5 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-emerald-200">İşlem Başarılı</div>
                    <div className="mt-0.5">{linkSuccessMessage}</div>
                  </div>
                </div>
              )}

              {claimError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300 flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-rose-400 flex-shrink-0" />
                  <span>{claimError}</span>
                </div>
              )}

              {!claimData ? (
                /* Step 1: Enter Code */
                <form
                  onSubmit={handleClaimSubmit}
                  className="rounded-xl border border-line bg-card p-5 space-y-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-accent/20 text-accent-soft border border-accent/20">
                      <KeyRound className="h-5 w-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">Yeni Cihaz Kodu</h4>
                      <p className="text-xs text-fg-mute">
                        Diğer cihazın açılış ekranındaki 6 haneli kodu yazın (örn: 849-213)
                      </p>
                    </div>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={deviceLinkCode}
                      onChange={(e) => setDeviceLinkCode(e.target.value)}
                      placeholder="Örn: 849-213"
                      maxLength={10}
                      className="w-full text-center tracking-widest font-mono text-lg font-semibold rounded-xl border border-line bg-panel px-4 py-3 text-white placeholder-fg-faint focus:border-accent focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={claimLoading || !deviceLinkCode.trim()}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-hi disabled:opacity-50 py-2.5 text-xs font-semibold text-white transition"
                  >
                    {claimLoading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        <span>Kod Doğrulanıyor...</span>
                      </>
                    ) : (
                      <>
                        <Smartphone className="h-4 w-4" />
                        <span>Cihazı Doğrula &amp; Devam Et</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                /* Step 2: Confirm & Approve Device */
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-4 ">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      <ShieldAlert className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white">Yeni Cihaz Giriş İsteği</h4>
                      <p className="text-xs text-amber-200 mt-1">
                        Aşağıdaki cihaz bu hesabınıza giriş yapmak istiyor. İzin verilsin mi?
                      </p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-ink border border-line p-3 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-fg-mute">Hedef Cihaz:</span>
                      <span className="text-white font-medium">{claimData.targetDeviceInfo}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-fg-mute">Eşleme Kodu:</span>
                      <span className="text-accent-soft font-mono font-semibold">
                        {deviceLinkCode}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-fg-mute">Aktarılacak Profil:</span>
                      <span className="text-emerald-400 font-semibold">
                        {identity?.displayName} ({identity?.userId.slice(0, 8)}...)
                      </span>
                    </div>
                  </div>

                  <div className="text-[12px] text-amber-300/80 leading-relaxed">
                    ⚠️ <strong>Önemli:</strong> İzin verdiğinizde hesabınızın şifreli anahtarı
                    aktarılacak ve her iki cihaz da aynı hesaba sahip olacaktır.
                  </div>

                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleRejectLink()}
                      className="flex-1 py-2 rounded-xl bg-raised hover:bg-raised-hi text-fg-soft text-xs font-semibold transition"
                    >
                      Reddet
                    </button>
                    <button
                      type="button"
                      disabled={approveLoading}
                      onClick={() => void handleApproveLink()}
                      className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow-lg shadow-emerald-900/30"
                    >
                      {approveLoading ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          <span>Şifreleniyor &amp; Aktarılıyor...</span>
                        </>
                      ) : (
                        <>
                          <Check className="h-4 w-4" />
                          <span>Girişe İzin Ver</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Security info box */}
              <div className="rounded-xl border border-line bg-card p-4 text-xs text-fg-mute space-y-2">
                <div className="font-semibold text-fg-soft flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-accent-soft" />
                  <span>Uçtan Uca Şifreli Güvenlik (E2EE)</span>
                </div>
                <p className="leading-relaxed text-[12px]">
                  Kimlik aktarımı Diffie-Hellman (X25519) ve AES-256-GCM ile tamamen cihazlarınız
                  arasında şifreli gerçekleşir. Özel anahtarınız sunucuya asla düz metin olarak
                  iletilmez.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-line bg-card px-6 py-3">
          <button
            onClick={onClose}
            className="rounded-full bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hi transition"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};

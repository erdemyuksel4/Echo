import {
  ListMusic,
  Mic,
  Monitor,
  MonitorOff,
  Music,
  Pause,
  Pencil,
  PhoneOff,
  Play,
  Settings,
  SkipForward,
  SlidersHorizontal,
  Square,
  Trash2,
  Video,
  Volume2,
  Headphones,
} from 'lucide-react';
import type { Channel, GroupMeta, MusicAction } from '@echo/shared';
import type { MenuItems } from '../../components/ui/ContextMenu';
import { openDialog } from '../../stores/useDialogStore';
import { useMusicStore } from '../../stores/useMusicStore';
import { getPeerSoundLevel, type PeerSoundKind } from '../../stores/usePeerSoundStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { useScreenShareStore } from '../../stores/useScreenShareStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { webrtcService } from '../webrtc';
import { wsService } from '../websocket';

export const MUSIC_BOT_ID = 'bot-music';

export function leaveVoice(): void {
  const { currentChannelId } = useVoiceStore.getState();
  const { isSharing, stopSharing } = useScreenShareStore.getState();
  if (isSharing && currentChannelId) void stopSharing(currentChannelId);
  webrtcService.leave();
}

/** The controls that act on your own microphone, headphones and camera. */
export function ownControlItems(): MenuItems {
  const { currentChannelId, isMuted, isDeafened, isCameraActive } = useVoiceStore.getState();
  if (!currentChannelId) return [];
  return [
    {
      label: 'Mikrofon',
      icon: Mic,
      isChecked: !isMuted && !isDeafened,
      onSelect: () => webrtcService.toggleMute(),
    },
    {
      label: 'Kulaklık',
      icon: Headphones,
      isChecked: !isDeafened,
      onSelect: () => webrtcService.toggleDeafen(),
    },
    {
      label: 'Kamera',
      icon: Video,
      isChecked: isCameraActive,
      onSelect: () =>
        void webrtcService
          .toggleCamera()
          .catch((err: unknown) => console.warn('Camera could not be switched:', err)),
    },
  ];
}

export function settingsItem(): MenuItems {
  return [
    {
      label: 'Ayarlar',
      icon: Settings,
      onSelect: () => useOverlayStore.getState().openSettings('voice'),
    },
  ];
}

export function openMusic(): void {
  useMusicStore.getState().setPanelOpen(true);
  if (useOverlayStore.getState().mode !== 'open') void window.echoApi.overlay.open();
}

/** Everything about the voice channel you are in. */
export function voiceRoomItems(): MenuItems {
  const { currentChannelId } = useVoiceStore.getState();
  if (!currentChannelId) return [];
  const { isSharing, stopSharing } = useScreenShareStore.getState();
  return [
    ...ownControlItems(),
    { type: 'separator' },
    isSharing
      ? {
          label: 'Yayını durdur',
          icon: MonitorOff,
          onSelect: () => void stopSharing(currentChannelId),
        }
      : { label: 'Yayın aç', icon: Monitor, onSelect: () => openDialog({ type: 'shareScreen' }) },
    { label: 'Müzik aç', icon: Music, onSelect: openMusic },
    {
      label: 'Ses yöneticisi',
      icon: SlidersHorizontal,
      onSelect: () => openDialog({ type: 'volumes' }),
    },
    { type: 'separator' },
    { label: 'Ayrıl', icon: PhoneOff, isDanger: true, onSelect: leaveVoice },
  ];
}

export function channelManagementItems(channel: Channel, canManage: boolean): MenuItems {
  if (!canManage) return [];
  return [
    { type: 'separator' },
    {
      label: 'Yeniden adlandır',
      icon: Pencil,
      onSelect: () => openDialog({ type: 'renameChannel', channel }),
    },
    {
      label: 'Kanalı sil',
      icon: Trash2,
      isDanger: true,
      onSelect: () => openDialog({ type: 'deleteChannel', channel }),
    },
  ];
}

export function voiceChannelItems(
  channel: Channel,
  group: Pick<GroupMeta, 'id' | 'name'> | null,
  canManage: boolean,
): MenuItems {
  const isJoined = useVoiceStore.getState().currentChannelId === channel.id;
  return [
    ...(isJoined
      ? voiceRoomItems()
      : [
          group && {
            label: 'Katıl',
            icon: Volume2,
            onSelect: () => void webrtcService.join(group.id, group.name, channel.id, channel.name),
          },
        ]),
    ...channelManagementItems(channel, canManage),
  ];
}

const soundItem = (userId: string, kind: PeerSoundKind, label: string): MenuItems[number] => ({
  type: 'slider',
  label,
  value: Math.round(getPeerSoundLevel(userId, kind) * 100),
  max: 200,
  onChange: (value) => webrtcService.setPeerSoundLevel(userId, kind, value / 100),
});

export function volumeItems(userId: string): MenuItems {
  const { peerVolumes, peerMuted } = useVoiceStore.getState();
  const isMuted = Boolean(peerMuted[userId]);
  return [
    {
      type: 'slider',
      label: 'Ses düzeyi',
      value: Math.round((peerVolumes[userId] ?? 1) * 100),
      max: 200,
      onChange: (value) => webrtcService.setPeerVolume(userId, value / 100),
    },
    {
      label: 'Sustur',
      isChecked: isMuted,
      onSelect: () => webrtcService.setPeerMuted(userId, !isMuted),
    },
    ...(userId.startsWith('bot-')
      ? []
      : [
          soundItem(userId, 'personal', 'Giriş ve çıkış sesi'),
          soundItem(userId, 'effects', 'Ses efektleri'),
        ]),
  ];
}

export function musicBotItems(): MenuItems {
  const channelId = useVoiceStore.getState().currentChannelId;
  const playback = useMusicStore.getState().getChannelPlayback(channelId);
  const isPlaying = playback?.status === 'playing';
  const send = (action: 'pause' | 'resume' | 'skip' | 'stop') => (): void => {
    if (channelId) wsService.sendMusicAction({ action, channelId } as MusicAction);
  };
  return [
    ...(channelId && playback?.currentTrack
      ? ([
          isPlaying
            ? { label: 'Duraklat', icon: Pause, onSelect: send('pause') }
            : { label: 'Devam et', icon: Play, onSelect: send('resume') },
          { label: 'Sonraki şarkı', icon: SkipForward, onSelect: send('skip') },
        ] satisfies MenuItems)
      : []),
    { label: 'Şarkı sırası', icon: ListMusic, onSelect: openMusic },
    { type: 'separator' },
    ...volumeItems(MUSIC_BOT_ID),
    { type: 'separator' },
    channelId && {
      label: 'Müziği durdur',
      icon: Square,
      isDanger: true,
      onSelect: send('stop'),
    },
  ];
}

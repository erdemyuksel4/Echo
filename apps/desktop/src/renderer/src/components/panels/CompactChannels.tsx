import React from 'react';
import { Headphones, Inbox, Mic, MicOff, PhoneOff, Settings, VolumeX } from 'lucide-react';
import { UserAudioState } from '@echo/shared';
import { leaveVoice } from '../../services/menus/voiceMenus';
import { openProfile, openUserMenu } from '../../services/menus/userMenu';
import { webrtcService } from '../../services/webrtc';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { useGroupPhotoStore } from '../../stores/useGroupPhotoStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { PRESENCE_LOOKS, usePresenceStore } from '../../stores/usePresenceStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { Avatar } from '../ui/Avatar';
import { CompactPanel } from './CompactPanel';

const OFF = '!bg-rose-500/20 !text-rose-400 hover:!bg-rose-500/30';

/** What must stay within reach during a call. */
const VoiceButtons: React.FC = () => {
  const { connectionStatus, audioState } = useVoiceStore();
  if (connectionStatus === 'disconnected') return null;
  const isDeafened = audioState === UserAudioState.DEAFENED;
  const isMuted = isDeafened || audioState === UserAudioState.MUTED;
  const muteLabel = isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat';
  const deafenLabel = isDeafened ? 'Sağırlaştırmayı Kaldır' : 'Sağırlaştır';
  const MicIcon = isMuted ? MicOff : Mic;
  const SoundIcon = isDeafened ? VolumeX : Headphones;
  return (
    <>
      <button
        type="button"
        title={muteLabel}
        aria-label={muteLabel}
        onClick={() => webrtcService.toggleMute()}
        className={`icon-button ${isMuted ? OFF : ''}`}
      >
        <MicIcon className="h-4 w-4" />
      </button>
      <button
        type="button"
        title={deafenLabel}
        aria-label={deafenLabel}
        onClick={() => webrtcService.toggleDeafen()}
        className={`icon-button ${isDeafened ? OFF : ''}`}
      >
        <SoundIcon className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Bağlantıyı Kes"
        aria-label="Bağlantıyı Kes"
        onClick={leaveVoice}
        className="icon-button !bg-rose-600 !text-white hover:!bg-rose-500"
      >
        <PhoneOff className="h-4 w-4" />
      </button>
    </>
  );
};

/** The open group, the call and the own picture; a click on the group opens its channels. */
export const CompactChannels: React.FC<{ full: React.ReactNode }> = ({ full }) => {
  const { groups, activeGroupId, activeChannelId, channels, unreadCounts } = useChatStore();
  const photos = useGroupPhotoStore((s) => s.photos);
  const identity = useAuthStore((s) => s.identity);
  const openSettings = useOverlayStore((s) => s.openSettings);
  const look = PRESENCE_LOOKS[usePresenceStore((s) => s.mode)];
  const group = groups.find((g) => g.id === activeGroupId);
  const channel = channels.find((c) => c.id === activeChannelId);
  const hasUnread = channels.some((c) => c.id !== activeChannelId && unreadCounts[c.id]);

  return (
    <CompactPanel
      id="channels"
      label={group ? `Kanalları göster (${channel?.name ?? group.name})` : 'Özel mesajları göster'}
      icon={
        group ? (
          <>
            <Avatar
              id={group.id}
              name={group.name}
              size={40}
              shape="squircle"
              image={photos[group.id]?.image}
            />
            {hasUnread && (
              <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-ink bg-rose-500" />
            )}
          </>
        ) : (
          <Inbox className="h-6 w-6 text-fg-soft" />
        )
      }
      full={full}
    >
      <VoiceButtons />
      {identity && (
        <button
          type="button"
          title={`${identity.displayName} (${look.label})`}
          aria-label="Profilini göster"
          onClick={(e) => openProfile(e, identity)}
          onContextMenu={(e) => openUserMenu(e, identity)}
          className="relative shrink-0 rounded-full"
        >
          <Avatar
            id={identity.userId}
            name={identity.displayName}
            color={identity.avatarColor}
            size={38}
          />
          <span
            className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-[3px] ring-panel ${look.dot}`}
          />
        </button>
      )}
      <button
        type="button"
        title="Ayarlar"
        aria-label="Ayarlar"
        className="icon-button"
        onClick={() => openSettings('voice')}
      >
        <Settings className="h-[18px] w-[18px]" />
      </button>
    </CompactPanel>
  );
};

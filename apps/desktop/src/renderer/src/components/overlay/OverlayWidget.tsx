import React, { useLayoutEffect, useRef } from 'react';
import { MessageSquare, MicOff, VolumeX } from 'lucide-react';
import {
  computeAudioState,
  shownParticipants,
  UserAudioState,
  type VoiceParticipant,
} from '@echo/shared';
import { useAlertSettingsStore } from '../../stores/useAlertSettingsStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useChatStore } from '../../stores/useChatStore';
import { useDmStore } from '../../stores/useDmStore';
import { useMessagePopupStore, type MessagePopup } from '../../stores/useMessagePopupStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { Avatar } from '../ui/Avatar';
import { UserName } from '../ui/UserName';

const MAX_VISIBLE = 10;

const SAMPLE_PARTICIPANTS: VoiceParticipant[] = ['Ayşe', 'Bora', 'Can'].map((name, index) => ({
  userId: `sample-${name}`,
  displayName: name,
  muted: index === 2,
  deafened: false,
  speaking: index === 0,
  camera: false,
}));

const ParticipantRow: React.FC<{ participant: VoiceParticipant; isRight: boolean }> = ({
  participant,
  isRight,
}) => {
  const identity = useAuthStore((s) => s.identity);
  const localAudioState = useVoiceStore((s) => s.audioState);
  const isLocal = participant.userId === identity?.userId;
  const state =
    isLocal && !participant.playingSound ? localAudioState : computeAudioState(participant);
  const isSpeaking = state === UserAudioState.SPEAKING;

  return (
    <div
      className={`flex max-w-[240px] items-center gap-2 rounded-full bg-ink/85 p-1 ${
        isRight ? 'flex-row-reverse pl-3' : 'pr-3'
      }`}
    >
      <Avatar
        id={participant.userId}
        name={participant.displayName}
        size={28}
        isBot={participant.isBot}
        color={isLocal ? identity?.avatarColor : undefined}
        isSpeaking={isSpeaking}
      />
      <UserName userId={participant.userId} className="truncate text-xs font-semibold">
        {participant.displayName}
      </UserName>
      {state === UserAudioState.MUTED && <MicOff className="h-3.5 w-3.5 shrink-0 text-rose-400" />}
      {state === UserAudioState.DEAFENED && (
        <VolumeX className="h-3.5 w-3.5 shrink-0 text-rose-400" />
      )}
    </div>
  );
};

const PopupCard: React.FC<{ popup: MessagePopup }> = ({ popup }) => (
  <div role="status" className="w-[300px] rounded-xl bg-ink/95 px-3 py-2">
    <p className="truncate text-xs font-semibold text-accent-soft">{popup.title}</p>
    <p className="line-clamp-2 break-words text-sm text-white">{popup.body}</p>
  </div>
);

/** What stays on the edge of the screen while the panels are closed. */
export const OverlayWidget: React.FC<{ isPreview?: boolean }> = ({ isPreview = false }) => {
  const isRight = useOverlayStore((s) => s.placement.edge === 'right');
  const currentChannelId = useVoiceStore((s) => s.currentChannelId);
  const channelParticipants = useVoiceStore((s) => s.channelParticipants);
  const unreadCounts = useChatStore((s) => s.unreadCounts);
  const threads = useDmStore((s) => s.threads);
  const recent = useMessagePopupStore((s) => s.popups);
  const popups = isPreview ? [] : recent;

  const isOn = useAlertSettingsStore((s) => s.widget) || isPreview;
  const live =
    currentChannelId && isOn ? shownParticipants(channelParticipants[currentChannelId]) : [];
  const participants = isPreview && live.length === 0 ? SAMPLE_PARTICIPANTS : live;
  const hiddenCount = Math.max(0, participants.length - MAX_VISIBLE);
  const allUnread =
    Object.values(unreadCounts).reduce((sum, count) => sum + count, 0) +
    threads.reduce((sum, thread) => sum + thread.unreadCount, 0);
  const unread = isOn ? allUnread : 0;
  const isEmpty = participants.length === 0 && unread === 0 && popups.length === 0;

  return (
    <div
      className={`flex w-max flex-col gap-1.5 ${isEmpty ? '' : 'p-1'} ${
        isRight ? 'items-end' : 'items-start'
      }`}
    >
      {participants.slice(0, MAX_VISIBLE).map((p) => (
        <ParticipantRow key={p.userId} participant={p} isRight={isRight} />
      ))}
      {hiddenCount > 0 && (
        <span className="rounded-full bg-ink/85 px-3 py-1 text-xs font-semibold text-fg-soft">
          +{hiddenCount} kişi
        </span>
      )}
      {unread > 0 && (
        <span
          aria-label={`${unread} okunmamış mesaj`}
          className="flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {unread > 99 ? '99+' : unread}
        </span>
      )}
      {popups.map((popup) => (
        <PopupCard key={popup.id} popup={popup} />
      ))}
    </div>
  );
};

/** Keeps the small window exactly as large as the widget. */
export const PassiveOverlay: React.FC = () => {
  const ref = useRef<HTMLDivElement>(null);
  const sentSize = useRef('');

  const reportSize = (): void => {
    const element = ref.current;
    if (!element) return;
    const size = {
      width: Math.min(360, element.offsetWidth),
      height: Math.min(900, element.offsetHeight),
    };
    const key = `${size.width}x${size.height}`;
    if (key === sentSize.current) return;
    sentSize.current = key;
    void window.echoApi?.overlay.setWidgetSize(size);
  };

  // Subscribed to the stores rather than to layout: a hidden window produces no frames,
  // so a ResizeObserver would never report that there is something to show again.
  useLayoutEffect(() => {
    reportSize();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (): void => {
      clearTimeout(timer);
      timer = setTimeout(reportSize, 0);
    };
    const stops = [
      useVoiceStore.subscribe(update),
      useChatStore.subscribe(update),
      useDmStore.subscribe(update),
      useMessagePopupStore.subscribe(update),
      useAlertSettingsStore.subscribe(update),
    ];
    return () => {
      clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, []);

  return (
    <div ref={ref} className="w-max">
      <OverlayWidget />
    </div>
  );
};

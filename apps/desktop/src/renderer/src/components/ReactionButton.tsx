import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHostWindow } from '../hooks/useHostWindow';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';

const MAX_SHOWN = 12;
const MARGIN = 8;
const GAP = 6;

interface Props {
  emoji: string;
  userIds: string[];
  onToggle: () => void;
}

/** Who left this reaction. */
const ReactionPeople: React.FC<{ emoji: string; userIds: string[]; anchor: HTMLElement }> = ({
  emoji,
  userIds,
  anchor,
}) => {
  const host = useHostWindow();
  const members = useChatStore((s) => s.members);
  const identity = useAuthStore((s) => s.identity);
  const ref = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const card = ref.current?.getBoundingClientRect();
    if (!card) return;
    const box = anchor.getBoundingClientRect();
    const above = box.top - card.height - GAP;
    setPlace({
      left: Math.max(MARGIN, Math.min(box.left, host.innerWidth - card.width - MARGIN)),
      top: above >= MARGIN ? above : box.bottom + GAP,
    });
  }, [anchor, host, userIds.length]);

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      style={place}
      className="pointer-events-none fixed z-[90] w-max max-w-[240px] rounded-xl bg-ink p-2.5 shadow-panel"
    >
      <div className="mb-1.5 text-xs font-semibold text-fg-mute">
        {emoji} {userIds.length} kişi
      </div>
      <div className="space-y-1">
        {userIds.slice(0, MAX_SHOWN).map((id) => {
          const name = members.find((m) => m.userId === id)?.displayName ?? 'Gruptan ayrılmış biri';
          const isOwn = id === identity?.userId;
          return (
            <div key={id} className="flex items-center gap-2 text-xs">
              <Avatar
                id={id}
                name={name}
                size={20}
                color={isOwn ? identity.avatarColor : undefined}
              />
              <UserName userId={id} className="truncate font-semibold">
                {name}
                {isOwn && ' (Sen)'}
              </UserName>
            </div>
          );
        })}
      </div>
      {userIds.length > MAX_SHOWN && (
        <div className="mt-1.5 text-xs text-fg-mute">ve {userIds.length - MAX_SHOWN} kişi daha</div>
      )}
    </div>,
    host.document.body,
  );
};

export const ReactionButton: React.FC<Props> = ({ emoji, userIds, onToggle }) => {
  const ownId = useAuthStore((s) => s.identity?.userId);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const hasReacted = ownId !== undefined && userIds.includes(ownId);
  return (
    <>
      <button
        type="button"
        data-reaction={emoji}
        aria-label={`${emoji} tepkisi, ${userIds.length} kişi`}
        aria-pressed={hasReacted}
        onClick={onToggle}
        onMouseEnter={(e) => setAnchor(e.currentTarget)}
        onMouseLeave={() => setAnchor(null)}
        onFocus={(e) => setAnchor(e.currentTarget)}
        onBlur={() => setAnchor(null)}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition-colors ${
          hasReacted ? 'bg-accent text-white' : 'bg-ink text-fg-soft hover:bg-raised-hi'
        }`}
      >
        <span>{emoji}</span>
        <span className="text-[12px] font-semibold">{userIds.length}</span>
      </button>
      {anchor && <ReactionPeople emoji={emoji} userIds={userIds} anchor={anchor} />}
    </>
  );
};

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Pencil } from 'lucide-react';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { openDirectMessages } from '../services/menus/userMenu';
import { useAuthStore } from '../stores/useAuthStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import {
  closeProfileCard,
  useProfileCardStore,
  type CardUser,
} from '../stores/useProfileCardStore';
import { useProfileStore } from '../stores/useProfileStore';
import { Avatar } from './ui/Avatar';
import { UserName } from './ui/UserName';
import { colorFor } from './ui/colors';

const MARGIN = 8;
const GAP = 12;

interface ViewProps {
  user: CardUser;
  about: string;
  backgroundUrl: string | null;
  /** Shown instead of the stored picture, for the preview in the settings. */
  avatarUrl?: string | null;
  children?: React.ReactNode;
}

/** The card itself, also used as the preview in the settings. */
export const ProfileCardView: React.FC<ViewProps> = ({
  user,
  about,
  backgroundUrl,
  avatarUrl,
  children,
}) => {
  const color = user.avatarColor ?? colorFor(user.userId);
  return (
    <div className="w-[300px] overflow-hidden rounded-2xl bg-ink shadow-panel">
      <div className="h-[120px]" style={{ backgroundColor: color }}>
        {backgroundUrl && (
          <img
            src={backgroundUrl}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        )}
      </div>
      <div className="px-4 pb-4">
        <div className="-mt-10 mb-2 w-fit rounded-full bg-ink p-1.5">
          <Avatar
            id={user.userId}
            name={user.displayName}
            color={color}
            size={76}
            isMoving
            imageUrl={avatarUrl}
          />
        </div>
        <h2 className="break-words text-lg font-semibold">
          <UserName userId={user.userId}>{user.displayName}</UserName>
        </h2>
        {about && (
          <p className="mt-1.5 select-text whitespace-pre-wrap break-words text-xs text-fg-soft">
            {about}
          </p>
        )}
        {children && <div className="mt-4 flex gap-2">{children}</div>}
      </div>
    </div>
  );
};

const FloatingCard: React.FC<{
  user: CardUser;
  host: Window;
  position: { x: number; y: number };
}> = ({ user, host, position }) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState(position);
  const identity = useAuthStore((s) => s.identity);
  const shown = useProfileStore((s) => s.profiles[user.userId]);
  const isOwn = identity?.userId === user.userId;
  useEscapeClose(true, closeProfileCard);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const { width, height } = card.getBoundingClientRect();
    const fitsRight = position.x + GAP + width + MARGIN <= host.innerWidth;
    setPlace({
      x: Math.max(MARGIN, fitsRight ? position.x + GAP : position.x - GAP - width),
      y: Math.max(MARGIN, Math.min(position.y - 40, host.innerHeight - height - MARGIN)),
    });
  }, [position, host, shown]);

  useEffect(() => {
    cardRef.current?.focus();
    const closeOutside = (event: Event): void => {
      if (!cardRef.current?.contains(event.target as Node)) closeProfileCard();
    };
    host.document.addEventListener('mousedown', closeOutside, true);
    host.addEventListener('blur', closeProfileCard);
    return () => {
      host.document.removeEventListener('mousedown', closeOutside, true);
      host.removeEventListener('blur', closeProfileCard);
    };
  }, [host]);

  const name = isOwn ? identity.displayName : user.displayName;
  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={`${name} profili`}
      tabIndex={-1}
      style={{ left: place.x, top: place.y }}
      className="fixed z-[90] !outline-none"
    >
      <ProfileCardView
        user={{ ...user, displayName: name }}
        about={shown?.profile.about ?? ''}
        backgroundUrl={shown?.backgroundUrl ?? null}
      >
        {isOwn ? (
          <button
            type="button"
            className="pill-primary flex-1 justify-center"
            onClick={() => {
              closeProfileCard();
              useOverlayStore.getState().openSettings('profile');
            }}
          >
            <Pencil className="h-4 w-4" />
            Profili düzenle
          </button>
        ) : (
          <button
            type="button"
            className="pill-primary flex-1 justify-center"
            onClick={() => {
              closeProfileCard();
              openDirectMessages({
                peerId: user.userId,
                peerName: name,
                peerColor: user.avatarColor ?? colorFor(user.userId),
              });
            }}
          >
            <MessageSquare className="h-4 w-4" />
            Mesaj gönder
          </button>
        )}
      </ProfileCardView>
    </div>
  );
};

/** Draws the open profile card in the window where the person was clicked. */
export const ProfileCardHost: React.FC = () => {
  const card = useProfileCardStore((s) => s.card);
  if (!card || card.host.closed) return null;
  const { document } = card.host;
  return createPortal(
    <FloatingCard key={card.id} user={card.user} host={card.host} position={card.position} />,
    document.fullscreenElement ?? document.body,
  );
};

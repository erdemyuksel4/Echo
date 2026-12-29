import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Pencil, ZoomIn, type LucideIcon } from 'lucide-react';
import type { ProfileImageKind } from '@echo/shared';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { openDirectMessages } from '../services/menus/userMenu';
import { useChatStore } from '../stores/useChatStore';
import { useMemberRoles } from '../stores/useRoleStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import {
  closeProfileCard,
  useProfileCardStore,
  type CardUser,
} from '../stores/useProfileCardStore';
import { useProfileStore } from '../stores/useProfileStore';
import { ImageViewerModal } from './ImageViewerModal';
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
  /** Makes the pictures buttons that lead to changing them. */
  onEdit?: (kind: ProfileImageKind) => void;
  /** Makes the pictures there are buttons that show them large. */
  onView?: (kind: ProfileImageKind) => void;
  children?: React.ReactNode;
}

const PictureButton: React.FC<{ label: string; icon: LucideIcon; onClick: () => void }> = ({
  label,
  icon: Icon,
  onClick,
}) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    onClick={onClick}
    className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/55 text-white opacity-0 transition-opacity hover:opacity-100 focus-visible:opacity-100"
  >
    <Icon className="h-5 w-5" />
  </button>
);

/** The card itself, also used as the preview in the settings. */
export const ProfileCardView: React.FC<ViewProps> = ({
  user,
  about,
  backgroundUrl,
  avatarUrl,
  onEdit,
  onView,
  children,
}) => {
  const color = user.avatarColor ?? colorFor(user.userId);
  const hasAvatar = useProfileStore((s) => Boolean(s.profiles[user.userId]?.avatarUrl));
  const roles = useMemberRoles(
    useChatStore((s) => s.activeGroupId),
    useChatStore((s) => s.members.find((m) => m.userId === user.userId)?.roleIds),
  );
  return (
    <div className="w-[300px] overflow-hidden rounded-2xl bg-ink shadow-panel">
      <div className="relative h-[120px]" style={{ backgroundColor: color }}>
        {backgroundUrl && (
          <img
            src={backgroundUrl}
            alt=""
            draggable={false}
            className="h-full w-full object-cover"
          />
        )}
        {onEdit && (
          <PictureButton
            label="Arka planı değiştir"
            icon={Pencil}
            onClick={() => onEdit('background')}
          />
        )}
        {onView && backgroundUrl && (
          <PictureButton
            label="Arka planı büyüt"
            icon={ZoomIn}
            onClick={() => onView('background')}
          />
        )}
      </div>
      <div className="px-4 pb-4">
        <div className="relative -mt-10 mb-2 w-fit rounded-full bg-ink p-1.5">
          <Avatar
            id={user.userId}
            name={user.displayName}
            color={color}
            size={76}
            isMoving
            imageUrl={avatarUrl}
          />
          {onEdit && (
            <PictureButton
              label="Profil fotoğrafını değiştir"
              icon={Pencil}
              onClick={() => onEdit('avatar')}
            />
          )}
          {onView && hasAvatar && (
            <PictureButton
              label="Profil fotoğrafını büyüt"
              icon={ZoomIn}
              onClick={() => onView('avatar')}
            />
          )}
        </div>
        <h2 className="break-words text-lg font-semibold">
          <UserName userId={user.userId}>{user.displayName}</UserName>
        </h2>
        {roles.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {roles.map(({ id, name, color: roleColor }) => (
              <span
                key={id}
                className="flex items-center gap-1.5 rounded-full bg-raised px-2 py-0.5 text-xs text-fg-soft"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: roleColor }} />
                {name}
              </span>
            ))}
          </div>
        )}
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

/** The stored pictures are small, so they are drawn larger than they are. */
const LARGE = {
  avatar: { title: 'profil fotoğrafı', width: 'min(80vw, 70vh, 512px)' },
  background: { title: 'arka planı', width: 'min(85vw, 960px)' },
} as const;

function editProfile(): void {
  closeProfileCard();
  useOverlayStore.getState().openSettings('profile');
}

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
  const [viewed, setViewed] = useState<ProfileImageKind | null>(null);
  const viewedUrl =
    viewed === 'avatar' ? (shown?.movingAvatarUrl ?? shown?.avatarUrl) : shown?.backgroundUrl;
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
      className="no-drag fixed z-[90] !outline-none"
    >
      <ProfileCardView
        user={{ ...user, displayName: name }}
        about={shown?.profile.about ?? ''}
        backgroundUrl={shown?.backgroundUrl ?? null}
        onEdit={isOwn ? editProfile : undefined}
        onView={isOwn ? undefined : setViewed}
      >
        {isOwn ? (
          <button
            type="button"
            className="pill-primary flex-1 justify-center"
            onClick={editProfile}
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
      {viewed && viewedUrl && (
        <ImageViewerModal
          imageUrl={viewedUrl}
          imageName={`${name} ${LARGE[viewed].title}`}
          width={LARGE[viewed].width}
          onClose={() => setViewed(null)}
        />
      )}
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

import { create } from 'zustand';
import type { Profile, ProfileImageKind } from '@echo/shared';
import { forgetGif } from '../services/gifPlayer';
import type { StoredProfile } from '../services/profileDb';

export interface ShownProfile {
  profile: Profile;
  files: Record<ProfileImageKind, Blob | null>;
  /** Picture that does not move, for lists and messages. */
  avatarUrl: string | null;
  /** Only set for a GIF. */
  movingAvatarUrl: string | null;
  backgroundUrl: string | null;
}

interface ProfileState {
  profiles: Record<string, ShownProfile>;
  isLoaded: boolean;
}

/** Profiles by user id, as kept on this device. */
export const useProfileStore = create<ProfileState>(() => ({ profiles: {}, isLoaded: false }));

const urlOf = (blob: Blob | null): string | null => (blob ? URL.createObjectURL(blob) : null);

function release(shown: ShownProfile | undefined): void {
  if (shown?.movingAvatarUrl) forgetGif(shown.movingAvatarUrl);
  for (const url of [shown?.avatarUrl, shown?.movingAvatarUrl, shown?.backgroundUrl]) {
    if (url) URL.revokeObjectURL(url);
  }
}

export function showProfile({ userId, profile, files, still }: StoredProfile): void {
  const { profiles } = useProfileStore.getState();
  const previous = profiles[userId];
  const shown: ShownProfile = {
    profile,
    files,
    avatarUrl: urlOf(still ?? files.avatar),
    movingAvatarUrl: still ? urlOf(files.avatar) : null,
    backgroundUrl: urlOf(files.background),
  };
  useProfileStore.setState({ profiles: { ...profiles, [userId]: shown } });
  release(previous);
}

export function hideProfile(userId: string): void {
  const { [userId]: removed, ...profiles } = useProfileStore.getState().profiles;
  useProfileStore.setState({ profiles });
  release(removed);
}

import { create } from 'zustand';
import { GroupPhotoSchema, type GroupPhoto } from '@echo/shared';

const KEY_PREFIX = 'echo_group_photo_';

function load(): Record<string, GroupPhoto> {
  const photos: Record<string, GroupPhoto> = {};
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(KEY_PREFIX)) continue;
      const parsed = GroupPhotoSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? ''));
      if (parsed.success) photos[key.slice(KEY_PREFIX.length)] = parsed.data;
    }
  } catch (err) {
    console.warn('Group photos could not be read:', err);
  }
  return photos;
}

interface GroupPhotoState {
  /** Pictures by group id, kept on this device because the server has no copy. */
  photos: Record<string, GroupPhoto>;
  setPhoto: (groupId: string, photo: GroupPhoto) => void;
}

export const useGroupPhotoStore = create<GroupPhotoState>((set) => ({
  photos: load(),
  setPhoto: (groupId, photo) => {
    try {
      localStorage.setItem(KEY_PREFIX + groupId, JSON.stringify(photo));
    } catch (err) {
      console.warn('Group photo could not be kept:', err);
    }
    set((state) => ({ photos: { ...state.photos, [groupId]: photo } }));
  },
}));

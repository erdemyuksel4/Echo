import { ProfileSchema, type Profile, type ProfileImageKind } from '@echo/shared';
import { localStore } from './localDb';

/** One record per person; a newer profile replaces the older one. */
export interface StoredProfile {
  userId: string;
  profile: Profile;
  files: Record<ProfileImageKind, Blob | null>;
  /** First frame of a moving avatar. */
  still: Blob | null;
}

const run = localStore('echo-profiles', 'profiles', 'userId');

export async function readProfiles(): Promise<StoredProfile[]> {
  const records = await run<StoredProfile[]>('readonly', (store) => store.getAll());
  return records.filter((record) => ProfileSchema.safeParse(record.profile).success);
}

export const writeProfile = (record: StoredProfile): Promise<IDBValidKey> =>
  run('readwrite', (store) => store.put(record));

export const deleteProfile = (userId: string): Promise<undefined> =>
  run('readwrite', (store) => store.delete(userId));

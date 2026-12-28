import { ProfileSchema, type Profile, type ProfileImageKind } from '@echo/shared';

/** One record per person; a newer profile replaces the older one. */
export interface StoredProfile {
  userId: string;
  profile: Profile;
  files: Record<ProfileImageKind, Blob | null>;
  /** First frame of a moving avatar. */
  still: Blob | null;
}

const DB_NAME = 'echo-profiles';
const STORE = 'profiles';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'userId' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error('Profiles could not be opened'));
    };
  });
  return opening;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? new Error('Profile storage failed'));
  });
}

export async function readProfiles(): Promise<StoredProfile[]> {
  const records = await run<StoredProfile[]>('readonly', (store) => store.getAll());
  return records.filter((record) => ProfileSchema.safeParse(record.profile).success);
}

export const writeProfile = (record: StoredProfile): Promise<IDBValidKey> =>
  run('readwrite', (store) => store.put(record));

export const deleteProfile = (userId: string): Promise<undefined> =>
  run('readwrite', (store) => store.delete(userId));

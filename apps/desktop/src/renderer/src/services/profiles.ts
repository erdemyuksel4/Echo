import {
  buildProfilePayload,
  hashProfileFile,
  isProfileAuthentic,
  isProfileFileAuthentic,
  peopleToRemember,
  PROFILE_IMAGES,
  ProfileSignalSchema,
  type GroupMember,
  type Profile,
  type ProfileContent,
  type ProfileImage,
  type ProfileImageKind,
  type ProfileSignal,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';
import { hideProfile, showProfile, useProfileStore } from '../stores/useProfileStore';
import { dmWebSocketService } from './dmWebsocket';
import { getGroupMembers, watchGroupMembers } from './groupMembers';
import { cropToWebp } from './imageCrop';
import { deleteProfile, readProfiles, writeProfile } from './profileDb';
import {
  downloadProfile,
  handleTransferSignal,
  PROFILE_FILE_KINDS,
  uploadProfile,
  type ReceivedProfile,
} from './profileTransfer';
import { serverNow } from './serverClock';
import { wsService } from './websocket';

const CLEANUP_DELAY_MS = 1000;

type ProfileFiles = Record<ProfileImageKind, Blob | null>;

const myUserId = (): string | undefined => useAuthStore.getState().identity?.userId;
const dateOf = (userId: string): number =>
  useProfileStore.getState().profiles[userId]?.profile.updatedAt ?? 0;

async function keep(profile: Profile, files: ProfileFiles): Promise<void> {
  let still: Blob | null = null;
  if (files.avatar?.type === 'image/gif') {
    const { width, height, maxBytes } = PROFILE_IMAGES.avatar;
    still = await cropToWebp(files.avatar, width, height, maxBytes);
  }
  const record = { userId: profile.userId, profile, files, still };
  await writeProfile(record);
  showProfile(record);
}

// ── Our own profile ─────────────────────────────────────────────────────────

/** GIFs stay as they are, everything else is cropped to the shape it is shown in. */
export async function prepareProfileImage(kind: ProfileImageKind, file: File): Promise<Blob> {
  const { width, height, maxBytes } = PROFILE_IMAGES[kind];
  if (file.type !== 'image/gif') return cropToWebp(file, width, height, maxBytes);
  if (file.size > maxBytes) throw new RangeError('GIF is too large');
  // Fails for a damaged file, before anybody else gets it.
  (await createImageBitmap(file)).close();
  return new Blob([await file.arrayBuffer()], { type: 'image/gif' });
}

async function describe(file: Blob | null): Promise<ProfileImage | null> {
  if (!file) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = file.type === 'image/gif' ? 'image/gif' : 'image/webp';
  return { type, size: bytes.length, hash: hashProfileFile(bytes) };
}

export async function saveOwnProfile(
  name: string,
  about: string,
  files: ProfileFiles,
): Promise<void> {
  const userId = myUserId();
  if (!userId) throw new Error('No identity');
  const content: ProfileContent = {
    userId,
    name: name.trim(),
    about: about.trim(),
    avatar: await describe(files.avatar),
    background: await describe(files.background),
    updatedAt: Math.max(serverNow(), dateOf(userId) + 1),
  };
  const signed = await window.echoApi.signPayload(buildProfilePayload(content));
  if (!signed) throw new Error('Profile could not be signed');
  await keep({ ...content, pubkey: signed.pubkey, sig: signed.sig }, files);

  if (content.name !== useAuthStore.getState().identity?.displayName) {
    await useAuthStore.getState().rename(content.name);
    dmWebSocketService.reconnect();
  }
  for (const [groupId, { members }] of Object.entries(useChatStore.getState().groupSnapshots)) {
    if (!wsService.isConnected(groupId)) continue;
    syncOwnName(groupId, members);
    announceProfiles(groupId, members);
  }
}

/** Groups that were not connected when the name changed get it on the next visit. */
export function syncOwnName(groupId: string, members: GroupMember[]): void {
  const identity = useAuthStore.getState().identity;
  const listed = members.find((m) => m.userId === identity?.userId);
  if (identity && listed && listed.displayName !== identity.displayName) {
    wsService.renameSelf(groupId, identity.displayName);
  }
}

// ── Exchange between members ────────────────────────────────────────────────

const memberIdsOf = (groupId: string): string[] =>
  useChatStore.getState().groupSnapshots[groupId]?.members.map((m) => m.userId) ?? [];

/** Only profiles of this group's members, so nobody learns whom else we know. */
function knownProfiles(groupId: string): Record<string, number> {
  const dates = memberIdsOf(groupId).map((id) => [id, dateOf(id)] as const);
  return Object.fromEntries(dates.filter(([, date]) => date > 0));
}

function sendTo(groupId: string, userId: string, signal: ProfileSignal): void {
  if (wsService.isConnected(groupId)) wsService.sendFileSignal(userId, signal, groupId);
}

/** Tells everybody who is online which profiles we have; they answer with theirs. */
export function announceProfiles(groupId: string, members: GroupMember[]): void {
  // Until the stored profiles are read, others would send us what we already have.
  if (!useProfileStore.getState().isLoaded) return;
  const known = knownProfiles(groupId);
  for (const { userId, status } of members) {
    if (status !== 'online' || userId === myUserId()) continue;
    sendTo(groupId, userId, { type: 'profile-have', known, isReply: false });
  }
}

interface Wanted {
  userId: string;
  updatedAt: number;
  holders: { peerId: string; groupId: string }[];
}

const queue: Wanted[] = [];
let isDownloading = false;

function want(userId: string, updatedAt: number, peerId: string, groupId: string): void {
  if (updatedAt <= dateOf(userId)) return;
  const listed = queue.find((w) => w.userId === userId && w.updatedAt === updatedAt);
  if (listed) listed.holders.push({ peerId, groupId });
  else queue.push({ userId, updatedAt, holders: [{ peerId, groupId }] });
  void downloadNext();
}

async function downloadNext(): Promise<void> {
  if (isDownloading) return;
  isDownloading = true;
  try {
    for (let next = queue[0]; next; next = queue[0]) {
      const holder = next.holders.shift();
      if (!holder || next.updatedAt <= dateOf(next.userId)) {
        queue.shift();
        continue;
      }
      const { peerId, groupId } = holder;
      try {
        const received = await downloadProfile(peerId, next.userId, (signal) =>
          sendTo(groupId, peerId, signal),
        );
        if (received) await accept(next.userId, received);
      } catch (err) {
        console.warn('Profile could not be received:', err);
      }
    }
  } finally {
    isDownloading = false;
  }
}

async function accept(userId: string, { profile, files }: ReceivedProfile): Promise<void> {
  if (profile.userId !== userId || profile.updatedAt <= dateOf(userId)) return;
  if (!isProfileAuthentic(profile, serverNow()) || !mayKeep(userId)) return;
  const blobs: ProfileFiles = { avatar: null, background: null };
  for (const kind of PROFILE_FILE_KINDS) {
    const image = profile[kind];
    const bytes = files[kind];
    if (!image) continue;
    if (!bytes || !isProfileFileAuthentic(image, bytes)) return;
    blobs[kind] = new Blob([bytes], { type: image.type });
  }
  await keep(profile, blobs);
}

/** Returns false when the signal is not about profiles. */
export function handleProfileSignal(groupId: string, peerId: string, payload: unknown): boolean {
  const type = (payload as { type?: unknown } | null)?.type;
  if (typeof type !== 'string' || !type.startsWith('profile-')) return false;
  const parsed = ProfileSignalSchema.safeParse(payload);
  if (!parsed.success || !useProfileStore.getState().isLoaded) return true;
  const signal = parsed.data;
  const answer = (reply: ProfileSignal): void => sendTo(groupId, peerId, reply);
  const memberIds = memberIdsOf(groupId);

  if (signal.type === 'profile-have') {
    for (const [userId, updatedAt] of Object.entries(signal.known)) {
      if (memberIds.includes(userId)) want(userId, updatedAt, peerId, groupId);
    }
    if (!signal.isReply) {
      answer({ type: 'profile-have', known: knownProfiles(groupId), isReply: true });
    }
  } else if (signal.type === 'profile-request') {
    const shown = useProfileStore.getState().profiles[signal.userId];
    if (shown && memberIds.includes(signal.userId)) {
      uploadProfile(peerId, signal.transferId, shown.profile, shown.files, answer).catch(
        (err: unknown) => console.warn('Profile could not be sent:', err),
      );
    }
  } else {
    void handleTransferSignal(peerId, signal, answer);
  }
  return true;
}

// ── Forgetting ──────────────────────────────────────────────────────────────

function peopleKept(): Set<string> {
  const friends = useDmStore.getState().threads.map((t) => t.peerId);
  return peopleToRemember(myUserId() ?? '', getGroupMembers(), friends);
}

const mayKeep = (userId: string): boolean => peopleKept().has(userId);

let cleanupTimer: ReturnType<typeof setTimeout> | null = null;

function forgetStrangers(): void {
  cleanupTimer = null;
  // Before both lists are known, a friend would look like a stranger.
  if (!useDmStore.getState().hasLoadedThreads || !useProfileStore.getState().isLoaded) return;
  const kept = peopleKept();
  for (const userId of Object.keys(useProfileStore.getState().profiles)) {
    if (kept.has(userId)) continue;
    hideProfile(userId);
    deleteProfile(userId).catch((err: unknown) =>
      console.warn('Profile could not be deleted:', err),
    );
  }
}

function scheduleCleanup(): void {
  cleanupTimer ??= setTimeout(forgetStrangers, CLEANUP_DELAY_MS);
}

/** Loads the stored profiles and keeps them in step with our groups and friends. */
export function startProfiles(): () => void {
  readProfiles()
    .then((records) => {
      for (const record of records) {
        if (record.profile.updatedAt > dateOf(record.userId)) showProfile(record);
      }
    })
    .catch((err: unknown) => console.warn('Profiles could not be read:', err))
    .finally(() => {
      useProfileStore.setState({ isLoaded: true });
      scheduleCleanup();
      const { groupSnapshots } = useChatStore.getState();
      for (const [groupId, { members }] of Object.entries(groupSnapshots)) {
        announceProfiles(groupId, members);
      }
    });
  const stopGroups = watchGroupMembers(scheduleCleanup);
  const stopFriends = useDmStore.subscribe((state, previous) => {
    if (state.threads !== previous.threads) scheduleCleanup();
  });
  return () => {
    stopGroups();
    stopFriends();
  };
}

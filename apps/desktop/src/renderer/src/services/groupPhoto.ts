import {
  buildGroupPhotoPayload,
  GROUP_PHOTO_MAX_LENGTH,
  GROUP_PHOTO_SIZE,
  GroupPhotoSchema,
  isGroupPhotoAuthentic,
  ServerGroupPhotoRequestPayloadSchema,
  type GroupMember,
} from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { useGroupPhotoStore } from '../stores/useGroupPhotoStore';
import { useGroupSettingsStore } from '../stores/useGroupSettingsStore';
import { cropToAnimatedWebp } from './animatedPhoto';
import { cropToWebp } from './imageCrop';
import { serverNow } from './serverClock';
import { selectGroup } from './views';
import { wsService } from './websocket';

/** Several people are asked, since the first one may have an older picture or none. */
const MEMBERS_TO_ASK = 3;

const toBase64 = (bytes: Uint8Array): string =>
  btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

const MAX_PHOTO_BYTES = (GROUP_PHOTO_MAX_LENGTH / 4) * 3 - 2;

/** Crops the middle of a picture to a small square WebP, which moves when the picture does. */
export async function preparePhoto(file: Blob): Promise<string> {
  const animated = await cropToAnimatedWebp(file, MAX_PHOTO_BYTES);
  if (animated) return toBase64(animated);
  const photo = await cropToWebp(file, GROUP_PHOTO_SIZE, GROUP_PHOTO_SIZE, MAX_PHOTO_BYTES);
  return toBase64(new Uint8Array(await photo.arrayBuffer()));
}

/** Signs our new picture and sends it to everyone who is online. */
export async function publishGroupPhoto(groupId: string, image: string): Promise<void> {
  const previous = useGroupPhotoStore.getState().photos[groupId]?.updatedAt ?? 0;
  const content = { groupId, image, updatedAt: Math.max(serverNow(), previous + 1) };
  const signed = await window.echoApi.signPayload(buildGroupPhotoPayload(content));
  if (!signed) throw new Error('Photo could not be signed');
  const photo = { ...content, pubkey: signed.pubkey, sig: signed.sig };
  useGroupPhotoStore.getState().setPhoto(groupId, photo);
  // Only the open group is connected; the message waits until the connection is ready.
  if (useChatStore.getState().activeGroupId !== groupId) selectGroup(groupId);
  wsService.sendGroupPhoto(groupId, photo);
}

const knownDate = (groupId: string): number =>
  useGroupPhotoStore.getState().photos[groupId]?.updatedAt ?? 0;

/** Asks members who are online for a newer picture, the owner first. */
export function requestGroupPhoto(groupId: string, members: GroupMember[]): void {
  const myUserId = useAuthStore.getState().identity?.userId;
  members
    .filter((m) => m.status === 'online' && m.userId !== myUserId)
    .sort((a, b) => Number(b.role === 'owner') - Number(a.role === 'owner'))
    .slice(0, MEMBERS_TO_ASK)
    .forEach((m) => wsService.requestGroupPhoto(groupId, m.userId, knownDate(groupId)));
}

/** Somebody came online who may have the picture that nobody here had. */
export function requestMissingGroupPhoto(groupId: string, userId: string): void {
  if (userId === useAuthStore.getState().identity?.userId || knownDate(groupId) > 0) return;
  wsService.requestGroupPhoto(groupId, userId, 0);
}

export function receiveGroupPhoto(groupId: string, payload: unknown): void {
  const parsed = GroupPhotoSchema.safeParse(payload);
  const ownerId = useChatStore.getState().groupSnapshots[groupId]?.group.ownerId;
  if (!parsed.success || !ownerId) return;
  if (parsed.data.updatedAt <= knownDate(groupId)) return;
  const allowedSig = useGroupSettingsStore.getState().photoSigs[groupId];
  if (!isGroupPhotoAuthentic(parsed.data, groupId, ownerId, serverNow(), allowedSig)) return;
  useGroupPhotoStore.getState().setPhoto(groupId, parsed.data);
}

export function answerGroupPhotoRequest(groupId: string, payload: unknown): void {
  const parsed = ServerGroupPhotoRequestPayloadSchema.safeParse(payload);
  const photo = useGroupPhotoStore.getState().photos[groupId];
  if (!parsed.success || !photo || photo.updatedAt <= parsed.data.knownUpdatedAt) return;
  wsService.sendGroupPhoto(groupId, photo, parsed.data.fromUserId);
}

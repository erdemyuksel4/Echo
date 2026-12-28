import { SEALED_PREFIX, WsClientEvents } from '@echo/shared';

export const UPDATE_REQUIRED = 'Mesaj yazmak için Echo’yu güncelle.';
const UNREADABLE = '🔒 Şifreli mesaj. Okumak için Echo’yu güncelle.';
const SEALED_TEXT = new RegExp(`${SEALED_PREFIX}[^"\\\\]*`, 'g');

/** What an app that knows no encryption is told in place of the encrypted text. */
export const readableByOldApps = (payload: string): string =>
  payload.replace(SEALED_TEXT, UNREADABLE);

/** An old app would write as plain text what everybody else encrypts. */
const WRITING = new Set<string>([
  WsClientEvents.MSG_SEND,
  WsClientEvents.MSG_EDIT,
  WsClientEvents.DM_SEND,
]);
export const isWriting = (type: string): boolean => WRITING.has(type);

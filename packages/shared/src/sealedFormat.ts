export const MAX_MESSAGE_LENGTH = 4000;
/** An encrypted message also carries the names of its files, its poll and its quote. */
export const MAX_SEALED_LENGTH = 64 * 1024;

/** `e2ee:v2:<key>:<iv and encrypted body>`. The key is that of a group or two people's own. */
const SEALED = /^e2ee:v2:([0-9a-f]{32}|[0-9a-f]{64}-[0-9a-f]{64}):([A-Za-z0-9+/]{40,}={0,2})$/;
export const SEALED_PREFIX = 'e2ee:v2:';

export const isSealed = (content: string): boolean =>
  content.startsWith(SEALED_PREFIX) && SEALED.test(content);

export function parseSealed(content: string): { key: string; data: string } | null {
  const [, key, data] = SEALED.exec(content) ?? [];
  return key && data ? { key, data } : null;
}

export const isContentLengthValid = (content: string): boolean =>
  content.length <= MAX_MESSAGE_LENGTH ||
  (content.length <= MAX_SEALED_LENGTH && isSealed(content));

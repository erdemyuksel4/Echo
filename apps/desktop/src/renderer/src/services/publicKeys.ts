import { deriveUserId } from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { useChatStore } from '../stores/useChatStore';
import { getSignedAuthHeaders } from './signedFetch';

const found = new Map<string, string>();

/** A user id is made from the public key, so a wrong key from the server is noticed. */
const isTheirs = (userId: string, pubkey: unknown): pubkey is string =>
  typeof pubkey === 'string' && /^[0-9a-f]{64}$/i.test(pubkey) && deriveUserId(pubkey) === userId;

function fromGroups(userId: string): string | undefined {
  const { members, groupSnapshots } = useChatStore.getState();
  return [members, ...Object.values(groupSnapshots).map((g) => g.members)]
    .flat()
    .find((m) => m.userId === userId && isTheirs(userId, m.pubkey))?.pubkey;
}

async function fromServer(userId: string): Promise<string | undefined> {
  const response = await fetch(`${SERVER_HTTP_URL}/api/users/${userId}/pubkey`, {
    headers: await getSignedAuthHeaders('user-pubkey'),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error('Sunucuya ulaşılamadı.');
  const { pubkey } = (await response.json()) as { pubkey?: unknown };
  return isTheirs(userId, pubkey) ? pubkey : undefined;
}

export async function findPublicKey(userId: string): Promise<string | undefined> {
  const pubkey = found.get(userId) ?? fromGroups(userId) ?? (await fromServer(userId));
  if (pubkey) found.set(userId, pubkey);
  return pubkey;
}

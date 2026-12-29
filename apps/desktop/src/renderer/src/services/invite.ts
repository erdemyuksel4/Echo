import { SERVER_HTTP_URL } from '../config';
import { useChatStore } from '../stores/useChatStore';
import { getSignedAuthHeaders } from './signedFetch';

async function callGroup(path: string, target: string, method: string): Promise<Response | null> {
  try {
    const headers = await getSignedAuthHeaders(target);
    const response = await fetch(`${SERVER_HTTP_URL}/api/groups/${path}`, { method, headers });
    return response.ok ? response : null;
  } catch (err) {
    console.warn('Group request failed:', err);
    return null;
  }
}

async function readCode(response: Response | null): Promise<string | null> {
  if (!response) return null;
  const { inviteCode } = (await response.json()) as { inviteCode?: string };
  return inviteCode ?? null;
}

/** The group's invite code; asks the server when the group has not been opened yet. */
export async function getInviteCode(groupId: string): Promise<string | null> {
  const known = useChatStore.getState().groupSnapshots[groupId]?.inviteCode;
  if (known) return known;
  return readCode(await callGroup(`${groupId}/invite`, `invite:${groupId.toLowerCase()}`, 'GET'));
}

/** Replaces the invite code; the old one stops working. Only the owner may do this. */
export async function renewInviteCode(groupId: string): Promise<string | null> {
  const code = await readCode(
    await callGroup(`${groupId}/invite/renew`, `invite-renew:${groupId.toLowerCase()}`, 'POST'),
  );
  if (code) useChatStore.getState().setInviteCode(groupId, code);
  return code;
}

/** Takes somebody out of the group and does not let them come back. */
export async function banMember(groupId: string, userId: string): Promise<boolean> {
  const target = `member-ban:${groupId.toLowerCase()}:${userId}`;
  return (await callGroup(`${groupId}/bans/${userId}`, target, 'DELETE')) !== null;
}

/** Takes somebody out of the group. Only the owner may do this. */
export async function removeMember(groupId: string, userId: string): Promise<boolean> {
  const target = `member-remove:${groupId.toLowerCase()}:${userId}`;
  return (await callGroup(`${groupId}/members/${userId}`, target, 'DELETE')) !== null;
}

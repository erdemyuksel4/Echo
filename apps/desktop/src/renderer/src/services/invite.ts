import { SERVER_HTTP_URL } from '../config';
import { useChatStore } from '../stores/useChatStore';
import { getSignedAuthHeaders } from './signedFetch';

/** The group's invite code; asks the server when the group has not been opened yet. */
export async function getInviteCode(groupId: string): Promise<string> {
  const { groupSnapshots, activeGroupId, defaultInviteCode } = useChatStore.getState();
  const known =
    groupSnapshots[groupId]?.inviteCode ?? (activeGroupId === groupId ? defaultInviteCode : null);
  if (known) return known;
  try {
    const headers = await getSignedAuthHeaders(`invite:${groupId.toLowerCase()}`);
    const response = await fetch(`${SERVER_HTTP_URL}/api/groups/${groupId}/invite`, { headers });
    const data = response.ok ? ((await response.json()) as { inviteCode?: string }) : {};
    if (data.inviteCode) return data.inviteCode;
  } catch (err) {
    console.warn('Invite code could not be loaded:', err);
  }
  return `ECHO-${groupId.toLowerCase()}`;
}

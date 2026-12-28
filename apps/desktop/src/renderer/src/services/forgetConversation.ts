import { useDmStore } from '../stores/useDmStore';
import { useMuteStore } from '../stores/useMuteStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { sharesGroupWith } from './groupMembers';
import { forgetSeen } from './lastSeen';

/**
 * Removes a person from our messages together with everything kept about them. Their profile goes
 * with the conversation unless they are still a member of one of our groups.
 */
export function forgetConversation(peerId: string): void {
  useDmStore.getState().removeThread(peerId);
  forgetSeen(peerId);
  const { mutedIds, toggleMuted } = useMuteStore.getState();
  if (mutedIds.includes(peerId)) toggleMuted(peerId);
  if (!sharesGroupWith(peerId)) useVoiceStore.getState().forgetPeer(peerId);
}

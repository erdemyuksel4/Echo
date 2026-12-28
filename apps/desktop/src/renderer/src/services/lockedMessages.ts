import { isSealed } from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { replaceRunningPolls, useRunningPollStore } from '../stores/useRunningPollStore';
import { openMessages, openRunningPolls } from './sealedMessages';

/** Opens what arrived before its key did. */
export async function openLockedMessages(groupId: string): Promise<void> {
  const { groupSnapshots, messages, threadMessages, activeThreadMessage } = useChatStore.getState();
  const channelIds = new Set(groupSnapshots[groupId]?.channels.map((c) => c.id));
  const locked = [
    ...Object.values(messages).flat(),
    ...Object.values(threadMessages).flat(),
    ...(activeThreadMessage ? [activeThreadMessage] : []),
  ].filter((m) => channelIds.has(m.channelId) && isSealed(m.content));
  const opened = (await openMessages(groupId, locked)).filter((m) => !isSealed(m.content));
  if (opened.length > 0) useChatStore.getState().replaceLocked(opened);

  const polls = useRunningPollStore
    .getState()
    .polls.filter((p) => p.content && channelIds.has(p.channelId));
  replaceRunningPolls((await openRunningPolls(groupId, polls)).filter((p) => !p.content));
}

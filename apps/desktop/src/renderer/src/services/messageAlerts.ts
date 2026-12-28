import { isMentioned, type Message } from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { useChatStore } from '../stores/useChatStore';
import { isConversationVisible } from '../stores/useChatWindowStore';
import { isMuted } from '../stores/useMuteStore';
import { readMessageText } from './messageText';
import { soundService } from './sound';

const PREVIEW_LENGTH = 120;

/** Sound and notification for a message that somebody else wrote in one of our groups. */
export async function announceMessage(groupId: string, message: Message): Promise<void> {
  const text = await readMessageText(message.channelId, message.content);
  const { groups, groupSnapshots, activeChannelId, unreadCounts } = useChatStore.getState();
  const mentioned = isMentioned(text, useAuthStore.getState().identity?.displayName);

  // Being mentioned still gets through, as everywhere else.
  if (mentioned || !isMuted(message.channelId, groupId)) {
    soundService.playNotification();
    const isVisible = isConversationVisible(
      message.channelId,
      activeChannelId === message.channelId,
    );
    if (!isVisible || mentioned) {
      const channel = groupSnapshots[groupId]?.channels.find((c) => c.id === message.channelId);
      const group = groups.find((g) => g.id === groupId);
      const place = [group?.name, channel && `#${channel.name}`].filter(Boolean).join(' ');
      void window.echoApi?.showNotification({
        title: place ? `${message.authorName} (${place})` : message.authorName,
        body: text.slice(0, PREVIEW_LENGTH) || 'Dosya gönderdi',
      });
    }
  }
  const unread = Object.values(unreadCounts).reduce((sum, count) => sum + count, 0);
  void window.echoApi?.setBadgeCount(unread);
}

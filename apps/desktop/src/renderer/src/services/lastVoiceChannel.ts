import { useChatStore } from '../stores/useChatStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { webrtcService } from './webrtc';

const STORAGE_KEY = 'echo_last_voice_channel';

/** Remembers the joined voice channel for the shortcut. Returns a cleanup function. */
export function trackVoiceChannel(): () => void {
  return useVoiceStore.subscribe(({ currentChannelId }, before) => {
    if (!currentChannelId || currentChannelId === before.currentChannelId) return;
    try {
      localStorage.setItem(STORAGE_KEY, currentChannelId);
    } catch {
      // The shortcut then takes the group's first voice channel
    }
  });
}

/** Joins the last voice channel, or without one the first of the open group. */
export function joinLastVoiceChannel(): void {
  const { groups, groupSnapshots, activeGroupId } = useChatStore.getState();
  const voiceChannels = groups.flatMap((group) =>
    (groupSnapshots[group.id]?.channels ?? [])
      .filter((channel) => channel.type === 'voice')
      .map((channel) => ({ group, channel })),
  );
  const lastId = localStorage.getItem(STORAGE_KEY);
  const target =
    voiceChannels.find(({ channel }) => channel.id === lastId) ??
    voiceChannels.find(({ group }) => group.id === activeGroupId);
  if (!target) return;
  const { group, channel } = target;
  void webrtcService.join(group.id, group.name, channel.id, channel.name);
}

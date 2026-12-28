import React from 'react';
import { useChatStore } from '../../stores/useChatStore';
import { usePanelWindowStore } from '../../stores/usePanelWindowStore';
import { useVoiceStore } from '../../stores/useVoiceStore';
import { VoiceStageView } from '../VoiceStageView';
import { EmptyPanel } from './EmptyPanel';

/** The voice channel in its own window, also after switching to another group. */
export const VoiceWindowPanel: React.FC = () => {
  const { channels, activeGroupMeta, groupSnapshots } = useChatStore();
  const joinedId = useVoiceStore((s) => s.currentChannelId);
  const chosenId = usePanelWindowStore((s) => s.voiceChannelId);

  const places = [
    ...(activeGroupMeta ? [{ group: activeGroupMeta, channels }] : []),
    ...Object.values(groupSnapshots),
  ];
  for (const id of [chosenId, joinedId]) {
    for (const place of places) {
      const channel = place.channels.find((c) => c.id === id && c.type === 'voice');
      if (channel) return <VoiceStageView channel={channel} group={place.group} />;
    }
  }
  return <EmptyPanel id="voice" text="Bir ses kanalı seç, oda burada açılır." />;
};

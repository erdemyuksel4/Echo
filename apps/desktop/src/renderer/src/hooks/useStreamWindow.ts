import { useEffect } from 'react';
import { detachStreamAutomatically, dockPanel } from '../services/panelWindows';
import { usePanelWindowStore } from '../stores/usePanelWindowStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';

/** Moves the watched stream into a small window while its voice channel is not in view. */
export function useStreamWindow(dockedVoiceChannelId: string | null): void {
  const watchedChannelId = useScreenShareStore((s) => s.viewingShare?.channelId ?? null);
  const isAutomatic = usePanelWindowStore((s) => s.isStreamAutomatic);
  const isDetached = usePanelWindowStore((s) => s.hosts.stream !== undefined);
  const isVoiceDetached = usePanelWindowStore((s) => s.hosts.voice !== undefined);

  const isInView = isVoiceDetached || dockedVoiceChannelId === watchedChannelId;
  useEffect(() => {
    if (!watchedChannelId) {
      if (isDetached) dockPanel('stream');
    } else if (!isInView && !isDetached) {
      detachStreamAutomatically();
    } else if (isInView && isDetached && isAutomatic) {
      dockPanel('stream');
    }
  }, [watchedChannelId, isInView, isDetached, isAutomatic]);
}

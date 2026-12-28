import { create } from 'zustand';
import type { PanelId } from '@echo/shared';

interface PanelWindowState {
  /** Windows of the panels that are detached; a docked panel has no entry. */
  hosts: Partial<Record<PanelId, Window>>;
  /** The stream window was opened by leaving the voice channel's view, so it docks by itself. */
  isStreamAutomatic: boolean;
  /** Voice channel shown in the detached voice window. */
  voiceChannelId: string | null;
}

export const usePanelWindowStore = create<PanelWindowState>(() => ({
  hosts: {},
  isStreamAutomatic: false,
  voiceChannelId: null,
}));

export const isPanelDetached = (id: PanelId): boolean =>
  Boolean(usePanelWindowStore.getState().hosts[id]);

export function useIsPanelDetached(id: PanelId): boolean {
  return usePanelWindowStore((s) => s.hosts[id] !== undefined);
}

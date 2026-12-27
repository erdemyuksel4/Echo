import { create } from 'zustand';
import type { MusicPlaybackState } from '@echo/shared';

interface MusicStoreState {
  playbackStates: Record<string, MusicPlaybackState>;
  isPanelOpen: boolean;
  isExpandedStage: boolean;
  isAdPlaying: boolean;

  setPlaybackState: (state: MusicPlaybackState) => void;
  setPanelOpen: (open: boolean) => void;
  setExpandedStage: (expanded: boolean) => void;
  setIsAdPlaying: (isAd: boolean) => void;
  getChannelPlayback: (channelId: string | null) => MusicPlaybackState | null;
}

export const useMusicStore = create<MusicStoreState>((set, get) => ({
  playbackStates: {},
  isPanelOpen: false,
  isExpandedStage: true,
  isAdPlaying: false,

  setPlaybackState: (state) =>
    set((prev) => {
      const prevTrack = prev.playbackStates[state.channelId]?.currentTrack;
      const isNewSong = state.currentTrack && state.currentTrack.id !== prevTrack?.id;
      const shouldExpand = isNewSong && state.status === 'playing' ? true : prev.isExpandedStage;

      return {
        isExpandedStage: shouldExpand,
        isAdPlaying: isNewSong ? false : prev.isAdPlaying,
        playbackStates: {
          ...prev.playbackStates,
          [state.channelId]: state,
        },
      };
    }),

  setPanelOpen: (isPanelOpen) => set({ isPanelOpen }),

  setExpandedStage: (isExpandedStage) => set({ isExpandedStage }),

  setIsAdPlaying: (isAdPlaying) => set({ isAdPlaying }),

  getChannelPlayback: (channelId) => {
    if (!channelId) return null;
    return get().playbackStates[channelId] ?? null;
  },
}));

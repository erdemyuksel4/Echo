import { create } from 'zustand';
import type { ScreenShareState, ScreenQualityPreset } from '@echo/shared';
import { screenShareTransport, WatchCancelled } from '../services/screenShare/transport';
import { wsService } from '../services/websocket';
import { showToast } from './useMenuStore';
import { useVoiceStore } from './useVoiceStore';

export interface ViewingShareState {
  userId: string;
  displayName: string;
  channelId: string;
  stream: MediaStream | null;
  isLoading: boolean;
}

interface ShareSettings {
  quality: ScreenQualityPreset;
  mode: 'motion' | 'detail';
  hasAudio: boolean;
}

interface ScreenShareStoreState {
  /** What our running stream was started with, to announce it again after a reconnect. */
  shareSettings: ShareSettings | null;
  isSharing: boolean;
  localStream: MediaStream | null;
  activeShares: ScreenShareState[];
  viewingShare: ViewingShareState | null;
  viewerCount: number;

  // Viewer Audio Controls
  viewerVolume: number;
  isViewerMuted: boolean;
  setViewerVolume: (volume: number) => void;
  setIsViewerMuted: (isMuted: boolean) => void;

  setIsSharing: (sharing: boolean, stream?: MediaStream | null) => void;
  setChannelShares: (channelId: string, shares: ScreenShareState[]) => void;
  addOrUpdateShare: (share: ScreenShareState) => void;
  removeShare: (userId: string) => void;
  setViewingShare: (viewing: ViewingShareState | null) => void;
  setViewerCount: (count: number) => void;

  startSharing: (
    channelId: string,
    stream: MediaStream,
    quality: ScreenQualityPreset,
    mode: 'motion' | 'detail',
    hasAudio: boolean,
  ) => Promise<void>;
  stopSharing: (channelId: string) => Promise<void>;
  watchStream: (targetUserId: string, displayName: string, channelId: string) => Promise<void>;
  stopWatching: () => void;
}

const getInitialViewerVolume = (): number => {
  try {
    const val = localStorage.getItem('echo_screen_share_volume');
    return val !== null ? Math.max(0, Math.min(1, parseFloat(val))) : 1.0;
  } catch {
    return 1.0;
  }
};

const getInitialViewerMuted = (): boolean => {
  try {
    return localStorage.getItem('echo_screen_share_muted') === 'true';
  } catch {
    return false;
  }
};

export const useScreenShareStore = create<ScreenShareStoreState>((set, get) => ({
  shareSettings: null,
  isSharing: false,
  localStream: null,
  activeShares: [],
  viewingShare: null,
  viewerCount: 0,

  viewerVolume: getInitialViewerVolume(),
  isViewerMuted: getInitialViewerMuted(),

  setViewerVolume: (viewerVolume) => {
    try {
      localStorage.setItem('echo_screen_share_volume', String(viewerVolume));
    } catch {
      // Ignore
    }
    set({ viewerVolume });
  },

  setIsViewerMuted: (isViewerMuted) => {
    try {
      localStorage.setItem('echo_screen_share_muted', String(isViewerMuted));
    } catch {
      // Ignore
    }
    set({ isViewerMuted });
  },

  setIsSharing: (isSharing, localStream = null) => set({ isSharing, localStream }),
  setChannelShares: (channelId, shares) =>
    set((state) => ({
      activeShares: [...state.activeShares.filter((s) => s.channelId !== channelId), ...shares],
    })),

  addOrUpdateShare: (share) =>
    set((state) => {
      const idx = state.activeShares.findIndex((s) => s.userId === share.userId);
      if (idx !== -1) {
        const updated = [...state.activeShares];
        updated[idx] = share;
        return { activeShares: updated };
      }
      return { activeShares: [...state.activeShares, share] };
    }),

  removeShare: (userId) =>
    set((state) => {
      const updated = state.activeShares.filter((s) => s.userId !== userId);
      const isViewingThis = state.viewingShare?.userId === userId;
      if (isViewingThis) {
        screenShareTransport.stopWatching(userId);
      }
      return {
        activeShares: updated,
        viewingShare: isViewingThis ? null : state.viewingShare,
      };
    }),

  setViewingShare: (viewingShare) => set({ viewingShare }),
  setViewerCount: (viewerCount) => set({ viewerCount }),

  startSharing: async (channelId, stream, quality, mode, hasAudio) => {
    await screenShareTransport.startSharing(stream, channelId, quality);
    const shareSettings = { quality, mode, hasAudio };
    set({ isSharing: true, localStream: stream, viewerCount: 0, shareSettings });

    wsService.sendShareStart(channelId, quality, mode, hasAudio);
  },

  stopSharing: async (channelId) => {
    // First, because leaving the channel at the same moment would forget which group it was in.
    wsService.sendShareStop(channelId);
    set({ isSharing: false, localStream: null, viewerCount: 0, shareSettings: null });
    await screenShareTransport.stopSharing();
  },

  watchStream: async (targetUserId, displayName, channelId) => {
    if (useVoiceStore.getState().currentChannelId !== channelId) {
      showToast('Yayını izlemek için önce ses kanalına katıl.');
      return;
    }
    const previous = get().viewingShare;
    if (previous && previous.userId !== targetUserId) {
      screenShareTransport.stopWatching(previous.userId);
    }
    set({
      viewingShare: {
        userId: targetUserId,
        displayName,
        channelId,
        stream: null,
        isLoading: true,
      },
    });

    try {
      const stream = await screenShareTransport.watchStream(targetUserId, channelId);
      if (get().viewingShare?.userId !== targetUserId) return;
      set({
        viewingShare: {
          userId: targetUserId,
          displayName,
          channelId,
          stream,
          isLoading: false,
        },
      });
    } catch (err) {
      if (err instanceof WatchCancelled) return;
      console.error('Failed to watch screen share stream:', err);
      if (get().viewingShare?.userId === targetUserId) set({ viewingShare: null });
      showToast(`${displayName} kişisinin yayını açılamadı, tekrar dene.`);
    }
  },

  stopWatching: () => {
    const current = get().viewingShare;
    if (current) {
      screenShareTransport.stopWatching(current.userId);
    }
    set({ viewingShare: null });
  },
}));

/** A stream whose connection broke is opened again while it is still being shared. */
screenShareTransport.onStreamLost = (publisherId) => {
  const { viewingShare, watchStream } = useScreenShareStore.getState();
  if (viewingShare?.userId !== publisherId) return;
  void watchStream(publisherId, viewingShare.displayName, viewingShare.channelId);
};

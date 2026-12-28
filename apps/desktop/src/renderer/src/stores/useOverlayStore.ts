import { create } from 'zustand';
import { DEFAULT_OVERLAY_HOTKEY, DEFAULT_OVERLAY_PLACEMENT, type OverlayState } from '@echo/shared';

export type SettingsTab =
  | 'profile'
  | 'voice'
  | 'shortcuts'
  | 'overlay'
  | 'appearance'
  | 'notifications'
  | 'devices'
  | 'about';

interface OverlayUiState extends OverlayState {
  settingsTab: SettingsTab | null;
  isPlacingWidget: boolean;
  isMemberListOpen: boolean;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setPlacingWidget: (placing: boolean) => void;
  toggleMemberList: () => void;
}

export const useOverlayStore = create<OverlayUiState>((set, get) => ({
  mode: 'passive',
  hotkey: DEFAULT_OVERLAY_HOTKEY,
  openKey: null,
  hotkeyRegistered: true,
  shortcuts: { mute: null, deafen: null, camera: null, leave: null },
  unavailableShortcuts: [],
  hasKeyHelper: false,
  placement: DEFAULT_OVERLAY_PLACEMENT,
  introSeen: true,
  clickThrough: true,

  settingsTab: null,
  isPlacingWidget: false,
  // Small screens start without the member list so the chat keeps its width.
  isMemberListOpen: window.screen.width >= 1400,

  openSettings: (settingsTab = 'voice') => {
    set({ settingsTab, isPlacingWidget: false });
    // A detached panel can ask for the settings while the overlay is closed.
    if (get().mode !== 'open') void window.echoApi.overlay.open();
  },
  closeSettings: () => set({ settingsTab: null }),
  setPlacingWidget: (isPlacingWidget) => set({ isPlacingWidget, settingsTab: null }),
  toggleMemberList: () => set((state) => ({ isMemberListOpen: !state.isMemberListOpen })),
}));

/** Messages only count as read while the panels are on screen. */
export function isOverlayOpen(): boolean {
  return useOverlayStore.getState().mode === 'open';
}

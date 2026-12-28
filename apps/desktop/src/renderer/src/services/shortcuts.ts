import { comboTypesText, type ShortcutAction } from '@echo/shared';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { isTypingInEcho } from './typing';
import { webrtcService } from './webrtc';

const ACTIONS: Record<ShortcutAction, () => void> = {
  mute: () => webrtcService.toggleMute(),
  deafen: () => webrtcService.toggleDeafen(),
  camera: () => {
    webrtcService
      .toggleCamera()
      .catch((err: unknown) => console.warn('Camera could not be switched:', err));
  },
  leave: () => webrtcService.leave(),
};

/**
 * Every action belongs to a voice channel; outside one a stray key press does nothing. A
 * key that types is left alone while somebody writes in Echo.
 */
export function runShortcut(action: ShortcutAction): void {
  if (!useVoiceStore.getState().currentChannelId) return;
  const binding = useOverlayStore.getState().shortcuts[action];
  if (binding && comboTypesText(binding.combo) && isTypingInEcho()) return;
  ACTIONS[action]();
}

import type { ShortcutAction } from '@echo/shared';
import { useVoiceStore } from '../stores/useVoiceStore';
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

/** Every action belongs to a voice channel; outside one a stray key press does nothing. */
export function runShortcut(action: ShortcutAction): void {
  if (useVoiceStore.getState().currentChannelId) ACTIONS[action]();
}

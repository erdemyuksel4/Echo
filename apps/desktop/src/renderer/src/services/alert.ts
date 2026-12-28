import { useAlertSettingsStore } from '../stores/useAlertSettingsStore';
import { showMessagePopup } from '../stores/useMessagePopupStore';
import { usePresenceStore } from '../stores/usePresenceStore';
import { isOverlayOpen } from '../stores/useOverlayStore';
import { soundService } from './sound';

const PREVIEW_LENGTH = 120;

/** Announces a message whose conversation is not on screen, for example during a game. */
export function alertMessage(title: string, text: string): void {
  // Busy: the message only counts as unread.
  if (usePresenceStore.getState().mode === 'busy') return;
  const body = text.slice(0, PREVIEW_LENGTH) || 'Dosya gönderdi';
  const { desktop, popup } = useAlertSettingsStore.getState();
  soundService.play('alert');
  // Windows may hold its notifications back during games, so Echo also shows the message itself.
  if (popup && !isOverlayOpen()) showMessagePopup(title, body);
  // Silent, because Echo has just played its own sound.
  if (desktop) void window.echoApi?.showNotification({ title, body, silent: true });
}

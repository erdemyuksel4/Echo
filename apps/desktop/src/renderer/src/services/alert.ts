import { useAlertSettingsStore } from '../stores/useAlertSettingsStore';
import { showMessagePopup } from '../stores/useMessagePopupStore';
import { usePresenceStore } from '../stores/usePresenceStore';
import { isOverlayOpen, useOverlayStore } from '../stores/useOverlayStore';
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
  // An ordinary window has no place on the screen for that.
  if (popup && !isOverlayOpen() && !useOverlayStore.getState().isAppWindow)
    showMessagePopup(title, body);
  // Silent, because Echo has just played its own sound.
  if (desktop) void window.echoApi?.showNotification({ title, body, silent: true });
}

const GATHER_MS = 4000;
const gathering = new Map<string, number>();

/** The first one is announced at once; more of the same kind right after it become one. */
export function alertTogether(
  kind: string,
  title: string,
  text: string,
  summary: (more: number) => string,
): void {
  const more = gathering.get(kind);
  if (more !== undefined) {
    gathering.set(kind, more + 1);
    return;
  }
  gathering.set(kind, 0);
  alertMessage(title, text);
  setTimeout(() => {
    const count = gathering.get(kind) ?? 0;
    gathering.delete(kind);
    if (count > 0) alertMessage(title, summary(count));
  }, GATHER_MS);
}

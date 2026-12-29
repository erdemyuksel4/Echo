import { flushSync } from 'react-dom';
import type { OverlayState } from '@echo/shared';
import { closeTopLayer } from '../hooks/useEscapeClose';
import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';
import { clearMessagePopups } from '../stores/useMessagePopupStore';
import { switchToWindowLayout } from '../stores/useLayoutStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { attachPanel, openPanelMenu } from './panelWindows';
import { trackVoiceChannel } from './lastVoiceChannel';
import { trackNavigation } from './navigation';
import { runOpenKey, runPushToMute, runShortcut } from './shortcuts';
import { typeToChat } from './typeToChat';
import { handleViewKey, trackSelection } from './views';

const PAINT_TIMEOUT_MS = 80;

function markVisibleConversationRead(): void {
  const { activeGroupId, activeChannelId, setActiveChannel } = useChatStore.getState();
  if (activeGroupId) {
    if (activeChannelId && useChatStore.getState().unreadCounts[activeChannelId]) {
      setActiveChannel(activeChannelId);
    }
    return;
  }
  const { activePeer, clearUnread } = useDmStore.getState();
  if (activePeer) clearUnread(activePeer.peerId);
}

/** Two frames later the new content is on screen. A hidden window has no frames, so time out. */
function notifyWhenPainted(): void {
  let isDone = false;
  const notify = (): void => {
    if (isDone) return;
    isDone = true;
    void window.echoApi.overlay.notifyRendered();
  };
  requestAnimationFrame(() => requestAnimationFrame(notify));
  setTimeout(notify, PAINT_TIMEOUT_MS);
}

/** The next state shows the page again. */
function clearPage(): void {
  document.body.style.opacity = '0';
  notifyWhenPainted();
}

function applyState(state: OverlayState): void {
  document.body.style.opacity = '';
  const wasOpen = useOverlayStore.getState().mode === 'open';
  const isOpen = state.mode === 'open';
  const isHidden = wasOpen && !isOpen && !state.isAppWindow;
  if (isHidden && document.fullscreenElement) void document.exitFullscreen();
  // The next opening starts with no field focused, so 1, 2 and 3 switch views right away.
  if (isHidden && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }

  if (state.isAppWindow) switchToWindowLayout();
  flushSync(() => {
    useOverlayStore.setState(isHidden ? { ...state, isPlacingWidget: false } : state);
    if (isOpen && !wasOpen) {
      clearMessagePopups();
      markVisibleConversationRead();
    }
  });
  notifyWhenPainted();
}

function handleKeyDown(event: KeyboardEvent): void {
  const { mode, isPlacingWidget } = useOverlayStore.getState();
  if (mode !== 'open') return;
  if (!isPlacingWidget && handleViewKey(event)) return;
  if (!isPlacingWidget) typeToChat(event);
  if (event.key !== 'Escape') return;
  // Runs after every other listener, so a field that used Esc itself can prevent the close.
  setTimeout(() => {
    if (event.defaultPrevented || closeTopLayer()) return;
    // An ordinary window is closed by its own button.
    if (!useOverlayStore.getState().isAppWindow) void window.echoApi.overlay.close();
  }, 0);
}

/** Connects the renderer to the overlay window. Returns a cleanup function. */
export function startOverlay(): () => void {
  if (!window.echoApi?.overlay) return () => undefined;
  const { overlay } = window.echoApi;
  const stopState = overlay.onState(applyState);
  const stopClear = overlay.onClear(clearPage);
  const stopSettings = overlay.onOpenSettings(() => useOverlayStore.getState().openSettings());
  const stopShortcuts = overlay.onShortcut(runShortcut);
  const stopOpenKey = overlay.onOpenKey(runOpenKey);
  const stopDocking = window.echoApi.panel.onDock(attachPanel);
  const stopPanelMenu = window.echoApi.panel.onMenu(openPanelMenu);
  const stopPushToMute = overlay.onPushToMute(runPushToMute);
  const stopTracking = [trackSelection(), trackNavigation(), trackVoiceChannel()];
  void overlay.getState().then(applyState);
  window.addEventListener('keydown', handleKeyDown);
  return () => {
    stopState();
    stopClear();
    stopSettings();
    stopShortcuts();
    stopOpenKey();
    stopDocking();
    stopPanelMenu();
    stopPushToMute();
    stopTracking.forEach((stop) => stop());
    window.removeEventListener('keydown', handleKeyDown);
  };
}

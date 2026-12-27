import { flushSync } from 'react-dom';
import type { OverlayState } from '@echo/shared';
import { closeTopLayer } from '../hooks/useEscapeClose';
import { useChatStore } from '../stores/useChatStore';
import { useDmStore } from '../stores/useDmStore';
import { useOverlayStore } from '../stores/useOverlayStore';

const PAINT_DELAY_MS = 32;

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

function applyState(state: OverlayState): void {
  const wasOpen = useOverlayStore.getState().mode === 'open';
  const isOpen = state.mode === 'open';
  if (wasOpen && !isOpen && document.fullscreenElement) void document.exitFullscreen();

  flushSync(() => {
    useOverlayStore.setState(isOpen ? state : { ...state, isPlacingWidget: false });
    if (isOpen && !wasOpen) markVisibleConversationRead();
  });
  setTimeout(() => void window.echoApi.overlay.notifyRendered(), PAINT_DELAY_MS);
}

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || useOverlayStore.getState().mode !== 'open') return;
  // Runs after every other listener, so a field that used Esc itself can prevent the close.
  setTimeout(() => {
    if (!event.defaultPrevented && !closeTopLayer()) void window.echoApi.overlay.close();
  }, 0);
}

/** Connects the renderer to the overlay window. Returns a cleanup function. */
export function startOverlay(): () => void {
  if (!window.echoApi?.overlay) return () => undefined;
  const { overlay } = window.echoApi;
  const stopState = overlay.onState(applyState);
  const stopSettings = overlay.onOpenSettings(() => useOverlayStore.getState().openSettings());
  void overlay.getState().then(applyState);
  window.addEventListener('keydown', handleKeyDown);
  return () => {
    stopState();
    stopSettings();
    window.removeEventListener('keydown', handleKeyDown);
  };
}

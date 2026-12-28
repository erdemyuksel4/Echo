import { APP_NAME, PANEL_WINDOWS, panelWindowName, type PanelId } from '@echo/shared';
import { closeTopLayer } from '../hooks/useEscapeClose';
import { useChatStore } from '../stores/useChatStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { isPanelDetached, usePanelWindowStore } from '../stores/usePanelWindowStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { applyTheme } from './theme';
import { showChat, showInbox, showVoice } from './views';

const CLOSE_CHECK_MS = 100;

function copyStyles(target: Document): void {
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    const copy = target.importNode(node, true);
    // about:blank has no base address, so a relative stylesheet path would not resolve.
    if (node instanceof HTMLLinkElement) copy.setAttribute('href', node.href);
    target.head.append(copy);
  }
}

function setHost(id: PanelId, host: Window | null): void {
  usePanelWindowStore.setState((state) => {
    const hosts = { ...state.hosts };
    if (host) hosts[id] = host;
    else delete hosts[id];
    return { hosts };
  });
}

/** The main view must not stay on something that now has its own window. */
function moveMainViewAway(id: PanelId): void {
  const { activeGroupId, activeChannelId, channels } = useChatStore.getState();
  if (id === 'inbox' && !activeGroupId) showChat();
  const active = channels.find((c) => c.id === activeChannelId);
  if (id === 'voice' && active?.type === 'voice') {
    usePanelWindowStore.setState({ voiceChannelId: active.id });
    showChat();
  }
}

/** Moves a panel into its own window. */
export function detachPanel(id: PanelId): void {
  const open = usePanelWindowStore.getState().hosts[id];
  if (open && !open.closed) {
    open.focus();
    return;
  }

  const child = window.open('about:blank', panelWindowName(id));
  if (!child) return;
  child.document.documentElement.lang = 'tr';
  child.document.title = `${APP_NAME} ${PANEL_WINDOWS[id].title.toLocaleLowerCase('tr')}`;
  const nativeDrag = navigator.userAgent.includes('Windows') ? 'native-drag' : '';
  child.document.body.className = `panel-window ${nativeDrag} text-fg antialiased select-none`;
  copyStyles(child.document);
  applyTheme(child.document);

  // Closing the window from outside, such as with Alt+F4, raises no event here.
  const watch = setInterval(() => {
    if (!child.closed) return;
    clearInterval(watch);
    if (usePanelWindowStore.getState().hosts[id] !== child) return;
    setHost(id, null);
    if (id === 'stream') useScreenShareStore.getState().stopWatching();
  }, CLOSE_CHECK_MS);
  if (id === 'stream') usePanelWindowStore.setState({ isStreamAutomatic: false });
  setHost(id, child);
  moveMainViewAway(id);
}

/** Returns a panel to its place without changing what the main window shows. */
export function dockPanel(id: PanelId): void {
  const host = usePanelWindowStore.getState().hosts[id];
  setHost(id, null);
  host?.close();
}

/** Puts a panel back and shows the view it belongs to. */
export function attachPanel(id: PanelId): void {
  const { voiceChannelId } = usePanelWindowStore.getState();
  dockPanel(id);
  if (id === 'inbox') showInbox();
  if (id === 'chat') showChat();
  if (id === 'members') useOverlayStore.setState({ isMemberListOpen: true });
  if (id === 'stream') showVoice();
  if (id === 'voice' && useChatStore.getState().channels.some((c) => c.id === voiceChannelId)) {
    useChatStore.getState().setActiveChannel(voiceChannelId);
  }
}

/** A right-click on the bar of a detached window, which Windows does not give to the page. */
export function openPanelMenu(id: PanelId, point: { x: number; y: number }): void {
  const host = usePanelWindowStore.getState().hosts[id];
  host?.document.querySelector(`[data-dock-strip="${id}"]`)?.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: point.x,
      clientY: point.y,
    }),
  );
}

export function togglePanel(id: PanelId): void {
  if (isPanelDetached(id)) attachPanel(id);
  else detachPanel(id);
}

/** Leaving the voice channel's view keeps the watched stream in sight. */
export function detachStreamAutomatically(): void {
  detachPanel('stream');
  usePanelWindowStore.setState({ isStreamAutomatic: true });
}

/** Esc closes a menu or thread in a detached window, but never the window itself. */
export function handlePanelWindowKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  // Runs after React's own handlers, which may have used the key.
  setTimeout(() => {
    if (!event.defaultPrevented) closeTopLayer();
  }, 0);
}

/** Opens the overlay when the conversation just chosen would not be on screen otherwise. */
export function revealChat(): void {
  if (isPanelDetached('chat')) usePanelWindowStore.getState().hosts.chat?.focus();
  else if (useOverlayStore.getState().mode !== 'open') void window.echoApi.overlay.open();
}

import { APP_NAME, CHAT_WINDOW_NAME } from '@echo/shared';
import { closeTopLayer } from '../hooks/useEscapeClose';
import { applyTheme } from './theme';
import { useChatWindowStore } from '../stores/useChatWindowStore';

const CLOSE_CHECK_MS = 100;

function copyStyles(target: Document): void {
  for (const node of document.querySelectorAll('style, link[rel="stylesheet"]')) {
    const copy = target.importNode(node, true);
    // about:blank has no base address, so a relative stylesheet path would not resolve.
    if (node instanceof HTMLLinkElement) copy.setAttribute('href', node.href);
    target.head.append(copy);
  }
}

/** Moves the chat into its own window. */
export function detachChat(): void {
  const { host } = useChatWindowStore.getState();
  if (host && !host.closed) {
    host.focus();
    return;
  }

  const child = window.open('about:blank', CHAT_WINDOW_NAME);
  if (!child) return;
  child.document.documentElement.lang = 'tr';
  child.document.title = `${APP_NAME} sohbet`;
  child.document.body.className = 'chat-window text-fg antialiased select-none';
  copyStyles(child.document);
  applyTheme(child.document);

  // Closing the window from outside, such as with Alt+F4, raises no event here.
  const watch = setInterval(() => {
    if (!child.closed) return;
    clearInterval(watch);
    if (useChatWindowStore.getState().host === child) {
      useChatWindowStore.setState({ host: null, conversationId: null });
    }
  }, CLOSE_CHECK_MS);
  useChatWindowStore.setState({ host: child });
}

/** Esc closes a popover or thread in the chat window, but never the window itself. */
export function handleChatWindowKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return;
  // Runs after React's own handlers, which may have used the key.
  setTimeout(() => {
    if (!event.defaultPrevented) closeTopLayer();
  }, 0);
}

/** Returns the chat to the panels. */
export function attachChat(): void {
  const { host } = useChatWindowStore.getState();
  useChatWindowStore.setState({ host: null, conversationId: null });
  host?.close();
}

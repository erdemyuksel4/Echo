import {
  screen,
  type BrowserWindow,
  type Rectangle,
  type WindowOpenHandlerResponse,
} from 'electron';
import {
  APP_NAME,
  CHAT_WINDOW_MIN_HEIGHT,
  CHAT_WINDOW_MIN_WIDTH,
  CHAT_WINDOW_NAME,
  computeChatWindowBounds,
} from '@echo/shared';
import type { OverlayController } from './overlay';

const SAVE_DELAY_MS = 400;
const TOP_EDGE = 8;

/**
 * The detached conversation. The renderer opens it with window.open and draws into it, so it
 * shares the main window's process and state. Every other window.open request is refused, and
 * https links are handed to the browser.
 */
export function attachChatWindow(
  mainWindow: BrowserWindow,
  overlay: OverlayController,
  openInBrowser: (url: string) => void,
): void {
  const openLink = (url: string): WindowOpenHandlerResponse => {
    try {
      if (new URL(url).protocol === 'https:') openInBrowser(url);
    } catch {
      // Ignore invalid URLs
    }
    return { action: 'deny' };
  };

  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url !== 'about:blank' || frameName !== CHAT_WINDOW_NAME) return openLink(url);

    const saved = overlay.chatWindowBounds;
    const display = screen.getDisplayMatching(saved ?? mainWindow.getBounds());
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...computeChatWindowBounds(saved, display.workArea),
        minWidth: CHAT_WINDOW_MIN_WIDTH,
        minHeight: CHAT_WINDOW_MIN_HEIGHT,
        // An owned window always stays above its owner, so the open overlay cannot cover it.
        parent: mainWindow,
        frame: false,
        transparent: false,
        backgroundColor: '#2e2f35',
        resizable: true,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        title: `${APP_NAME} sohbet`,
      },
    };
  });

  mainWindow.webContents.on('did-create-window', (chat) => {
    chat.setAlwaysOnTop(true, 'screen-saver');
    chat.webContents.setWindowOpenHandler(({ url }) => openLink(url));
    // A file dropped beside the chat must not replace the page.
    chat.webContents.on('will-navigate', (event) => event.preventDefault());

    // Windows answers a double-click on the top resize edge by stretching the window over the
    // full height, and the page never sees it. Treat it like one on the bar just below.
    let bounds = chat.getBounds();
    const wasTopEdgeDoubleClicked = (next: Rectangle): boolean => {
      const { workArea } = screen.getDisplayMatching(next);
      const isStretched =
        next.height !== bounds.height &&
        next.width === bounds.width &&
        Math.abs(next.y - workArea.y) <= 1 &&
        Math.abs(next.height - workArea.height) <= 1;
      // Dragging the edge up to the top of the screen stretches the window too: leave that be.
      if (bounds.y - workArea.y <= TOP_EDGE) return false;
      return isStretched && Math.abs(screen.getCursorScreenPoint().y - bounds.y) <= TOP_EDGE;
    };

    let timer: NodeJS.Timeout | undefined;
    let isClosing = false;
    const handleChange = (): void => {
      if (isClosing) return;
      clearTimeout(timer);
      const next = chat.getBounds();
      if (wasTopEdgeDoubleClicked(next)) {
        isClosing = true;
        setImmediate(() => chat.close());
        return;
      }
      bounds = next;
      timer = setTimeout(() => {
        overlay.saveChatWindowBounds(bounds);
      }, SAVE_DELAY_MS);
    };
    chat.on('move', handleChange);
    chat.on('resize', handleChange);
    chat.on('close', () => {
      clearTimeout(timer);
      overlay.saveChatWindowBounds(bounds);
    });
  });
}

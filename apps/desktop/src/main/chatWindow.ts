import { screen, type BrowserWindow, type WindowOpenHandlerResponse } from 'electron';
import {
  CHAT_WINDOW_MIN_HEIGHT,
  CHAT_WINDOW_MIN_WIDTH,
  CHAT_WINDOW_NAME,
  computeChatWindowBounds,
} from '@echo/shared';
import type { OverlayController } from './overlay';

const SAVE_DELAY_MS = 400;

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
        title: 'Echo sohbet',
      },
    };
  });

  mainWindow.webContents.on('did-create-window', (chat) => {
    chat.setAlwaysOnTop(true, 'screen-saver');
    chat.webContents.setWindowOpenHandler(({ url }) => openLink(url));
    // A file dropped beside the chat must not replace the page.
    chat.webContents.on('will-navigate', (event) => event.preventDefault());

    let timer: NodeJS.Timeout | undefined;
    const save = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!chat.isDestroyed()) overlay.saveChatWindowBounds(chat.getBounds());
      }, SAVE_DELAY_MS);
    };
    chat.on('move', save);
    chat.on('resize', save);
    chat.on('close', () => {
      clearTimeout(timer);
      overlay.saveChatWindowBounds(chat.getBounds());
    });
  });
}

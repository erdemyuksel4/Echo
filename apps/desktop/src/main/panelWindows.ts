import {
  screen,
  type BrowserWindow,
  type Rectangle,
  type WindowOpenHandlerResponse,
} from 'electron';
import {
  APP_NAME,
  computePanelBounds,
  PANEL_WINDOWS,
  PanelIdSchema,
  panelIdFromWindowName,
  type PanelId,
} from '@echo/shared';
import { appIpc } from './appIpc';
import type { OverlayController } from './overlay';

const SAVE_DELAY_MS = 400;
const TOP_EDGE = 8;
/** Windows' message for a double-click outside the page, and its number for a title bar. */
const WM_NCLBUTTONDBLCLK = 0x00a3;
const HTCAPTION = 2;
const HTTOP = 12;

interface Drag {
  window: BrowserWindow;
  cursor: Electron.Point;
  bounds: Rectangle;
}

/**
 * Panels moved into windows of their own. The renderer opens them with window.open and draws
 * into them, so they share the main window's process and state. Every other window.open request
 * is refused, and https links are handed to the browser.
 */
export class PanelWindows {
  private readonly windows = new Map<PanelId, BrowserWindow>();
  private drag: Drag | null = null;

  constructor(
    private readonly overlay: OverlayController,
    private readonly openInBrowser: (url: string) => void,
  ) {
    // Only for Linux. On Windows the grey bar is a drag region, which moves without waiting for
    // the page; here a busy page makes the window lag behind the pointer.
    appIpc.on('panel:dragStart', (_, input: unknown) => {
      const window = this.find(input);
      this.drag = window
        ? { window, cursor: screen.getCursorScreenPoint(), bounds: window.getBounds() }
        : null;
    });
    appIpc.on('panel:dragMove', () => {
      if (!this.drag || this.drag.window.isDestroyed()) return;
      const { window, cursor, bounds } = this.drag;
      const now = screen.getCursorScreenPoint();
      // The size is set too: moving alone lets it drift on scaled screens.
      window.setBounds({
        ...bounds,
        x: bounds.x + now.x - cursor.x,
        y: bounds.y + now.y - cursor.y,
      });
    });
    appIpc.on('panel:dragEnd', () => {
      this.drag = null;
    });
    appIpc.handle('panel:resetPlace', (_, input: unknown) => {
      const window = this.find(input);
      const id = PanelIdSchema.safeParse(input);
      if (!window || !id.success) return;
      const { workArea } = screen.getDisplayMatching(window.getBounds());
      window.setBounds(computePanelBounds(id.data, null, workArea));
    });
  }

  attach(mainWindow: BrowserWindow): void {
    mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
      const id = panelIdFromWindowName(frameName);
      if (url !== 'about:blank' || !id) return this.openLink(url);
      return { action: 'allow', overrideBrowserWindowOptions: this.options(id, mainWindow) };
    });
    mainWindow.webContents.on('did-create-window', (window, { frameName }) => {
      const id = panelIdFromWindowName(frameName);
      if (id) this.track(id, window, mainWindow);
    });
  }

  /** Without the page that draws into them, the windows would stay empty. */
  closeAll(): void {
    for (const window of this.windows.values()) {
      if (!window.isDestroyed()) window.destroy();
    }
  }

  private find(input: unknown): BrowserWindow | null {
    const id = PanelIdSchema.safeParse(input);
    const window = id.success ? this.windows.get(id.data) : undefined;
    return window && !window.isDestroyed() ? window : null;
  }

  private openLink(url: string): WindowOpenHandlerResponse {
    try {
      if (new URL(url).protocol === 'https:') this.openInBrowser(url);
    } catch {
      // Ignore invalid URLs
    }
    return { action: 'deny' };
  }

  private options(
    id: PanelId,
    mainWindow: BrowserWindow,
  ): Electron.BrowserWindowConstructorOptions {
    const saved = this.overlay.panelBounds(id);
    const { workArea } = screen.getDisplayMatching(saved ?? mainWindow.getBounds());
    const { title, minWidth, minHeight } = PANEL_WINDOWS[id];
    return {
      ...computePanelBounds(id, saved, workArea),
      minWidth,
      minHeight,
      // An owned window always stays above its owner, so the open overlay cannot cover it.
      parent: mainWindow,
      frame: false,
      transparent: false,
      backgroundColor: '#2e2f35',
      resizable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: id === 'stream' || id === 'voice',
      skipTaskbar: true,
      alwaysOnTop: !this.overlay.isAppWindow,
      title: `${APP_NAME} ${title.toLocaleLowerCase('tr')}`,
    };
  }

  private track(id: PanelId, window: BrowserWindow, mainWindow: BrowserWindow): void {
    this.windows.set(id, window);
    if (!this.overlay.isAppWindow) window.setAlwaysOnTop(true, 'screen-saver');
    window.webContents.setWindowOpenHandler(({ url }) => this.openLink(url));
    // A file dropped beside the chat must not replace the page.
    window.webContents.on('will-navigate', (event) => event.preventDefault());

    // Windows answers a double-click on the top resize edge by stretching the window over the
    // full height, and the page never sees it. Treat it like one on the bar just below.
    let bounds = window.getBounds();
    const wasTopEdgeDoubleClicked = (next: Rectangle): boolean => {
      if (this.drag?.window === window) return false;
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
      if (isClosing || window.isFullScreen()) return;
      clearTimeout(timer);
      const next = window.getBounds();
      if (wasTopEdgeDoubleClicked(next)) {
        isClosing = true;
        // The page decides what docking means; closing would stop a watched stream.
        mainWindow.webContents.send('panel:dock', id);
        return;
      }
      bounds = next;
      timer = setTimeout(() => this.overlay.savePanelBounds(id, bounds), SAVE_DELAY_MS);
    };
    if (process.platform === 'win32') this.handleBarClicks(id, window, mainWindow);
    window.on('move', handleChange);
    window.on('resize', handleChange);
    window.on('close', () => {
      clearTimeout(timer);
      this.overlay.savePanelBounds(id, bounds);
    });
    window.on('closed', () => {
      if (this.windows.get(id) === window) this.windows.delete(id);
      if (this.drag?.window === window) this.drag = null;
    });
  }

  /** Windows keeps the clicks on a drag region to itself, so they are passed on to the page. */
  private handleBarClicks(id: PanelId, window: BrowserWindow, mainWindow: BrowserWindow): void {
    window.hookWindowMessage(WM_NCLBUTTONDBLCLK, (place) => {
      // The first pixels of the bar are the resize edge, and nobody can tell them apart.
      if ([HTCAPTION, HTTOP].includes(place.readUInt32LE(0)))
        mainWindow.webContents.send('panel:dock', id);
    });
    window.on('system-context-menu', (event) => {
      event.preventDefault();
      const cursor = screen.getCursorScreenPoint();
      const { x, y } = window.getContentBounds();
      mainWindow.webContents.send('panel:menu', id, { x: cursor.x - x, y: cursor.y - y });
    });
  }
}

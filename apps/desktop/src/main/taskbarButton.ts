import { BrowserWindow, type NativeImage } from 'electron';

/** A double-click must not open Echo and close it again. */
const REPEAT_MS = 500;

interface Options {
  title: string;
  icon: NativeImage;
  /** Resolves when Echo has the focus, or has given it back. */
  onClick: () => Promise<void>;
  onClose: () => void;
}

/**
 * Echo's button in the taskbar while it lies over other programs. The window of the panels
 * cannot have one: it is always shown, so Windows would give it the focus whenever another
 * window closes. This one is empty and always minimized, which Windows never picks by itself.
 */
export class TaskbarButton {
  private window: BrowserWindow | null = null;
  private lastClickAt = 0;

  constructor(private readonly options: Options) {}

  setShown(isShown: boolean): void {
    if (!isShown) {
      this.window?.destroy();
      this.window = null;
      return;
    }
    if (this.window) return;
    const window = new BrowserWindow({
      title: this.options.title,
      icon: this.options.icon,
      width: 1,
      height: 1,
      show: false,
      frame: false,
      hasShadow: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      opacity: 0,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    this.window = window;
    // Windows restores the window when its button is clicked or it is picked with Alt+Tab.
    window.on('restore', () => void this.handleClick(window));
    window.on('close', (event) => {
      event.preventDefault();
      this.options.onClose();
    });
    // Minimizing a window that was never shown would take the focus from a game.
    window.showInactive();
    window.minimize();
  }

  private async handleClick(window: BrowserWindow): Promise<void> {
    const now = Date.now();
    const isRepeat = now - this.lastClickAt < REPEAT_MS;
    this.lastClickAt = now;
    // Minimized only afterwards: until then Echo is in front and may pass the focus on.
    if (!isRepeat) await this.options.onClick();
    if (!window.isDestroyed()) window.minimize();
  }
}

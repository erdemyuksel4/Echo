import { app, nativeTheme, screen, type BrowserWindow } from 'electron';
import { computeAppWindowBounds, type AppWindowPlace } from '@echo/shared';

const SAVE_DELAY_MS = 400;
const BACKGROUND = '#26272b';
/** As high as the bar that the page draws (components/TitleBar.tsx). */
const TITLE_BAR_HEIGHT = 40;

/** Options of the main window while Echo is an ordinary window and not an overlay. */
export function appWindowOptions(
  place: AppWindowPlace | null,
): Electron.BrowserWindowConstructorOptions {
  nativeTheme.themeSource = 'dark';
  const { workArea } = place ? screen.getDisplayMatching(place.bounds) : screen.getPrimaryDisplay();
  return {
    ...computeAppWindowBounds(place?.bounds ?? null, workArea),
    minWidth: 940,
    minHeight: 560,
    backgroundColor: BACKGROUND,
    // The page draws the bar in the colors of the theme; Windows only adds its three buttons.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#d0d2d9', height: TITLE_BAR_HEIGHT },
  };
}

interface Handlers {
  onFocusChange: (isFocused: boolean) => void;
  save: (place: AppWindowPlace) => void;
}

/** Remembers where the window was and tells when somebody is looking at it. */
export function trackAppWindow(window: BrowserWindow, { onFocusChange, save }: Handlers): void {
  window.removeMenu();
  window.on('focus', () => onFocusChange(true));
  window.on('blur', () => onFocusChange(false));

  let timer: NodeJS.Timeout | undefined;
  const saveNow = (): void => {
    clearTimeout(timer);
    if (window.isDestroyed()) return;
    save({ bounds: window.getNormalBounds(), isMaximized: window.isMaximized() });
  };
  const saveSoon = (): void => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_DELAY_MS);
  };
  window.on('move', saveSoon);
  window.on('resize', saveSoon);
  window.on('close', saveNow);
}

/** The kind of a window cannot change while it exists, so Echo starts again. */
export function restartApp(hiddenArg: string, quit: () => void): void {
  app.relaunch({ args: process.argv.slice(1).filter((arg) => arg !== hiddenArg) });
  quit();
}

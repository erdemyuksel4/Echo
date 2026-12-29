import { existsSync, promises as fsPromises } from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, join } from 'path';
import {
  app,
  shell,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  Notification,
  session,
  clipboard,
  desktopCapturer,
  dialog,
} from 'electron';
import { electronApp, optimizer, is } from '@electron-toolkit/utils';
import { APP_NAME, createPressFilter, PROTOCOL_VERSION } from '@echo/shared';
import { appIpc, isAppPage, trustPage } from './appIpc';
import { registerIdentityIpc } from './identityIpc';
import { initAutoUpdater, wasUpdatedQuietly } from './updater';
import { musicPlayerManager } from './musicPlayer';
import { OverlayController } from './overlay';
import { PanelWindows } from './panelWindows';
import { registerEditIpc } from './editing';
import { registerFileIpc } from './fileIpc';
import { HIDDEN_ARG, initAutoStart } from './autoStart';
import { appWindowOptions, restartApp } from './appWindow';
import { TaskbarButton } from './taskbarButton';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Allow autoplay with sound without requiring a direct user gesture inside iframes
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// Linux screen share and display server compatibility (PipeWire & Wayland/X11 auto-detection)
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
  app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
}

// Custom profile support for multi-user simulation (e.g. --profile=user2 or ECHO_PROFILE=user2)
const profileArg = process.argv.find((a) => a.startsWith('--profile='));
const profileName = process.env.ECHO_PROFILE || (profileArg ? profileArg.split('=')[1] : undefined);

if (profileName) {
  const customUserData = join(app.getPath('appData'), `Echo_${profileName}`);
  app.setPath('userData', customUserData);
}

let mainWindow: BrowserWindow | null = null;
let overlay: OverlayController | null = null;
let panelWindows: PanelWindows | null = null;
let tray: Tray | null = null;
let taskbarButton: TaskbarButton | null = null;
let isQuitting = false;

function getPreloadPath(): string {
  const cjsPath = join(__dirname, '../preload/index.cjs');
  if (existsSync(cjsPath)) {
    console.log('[Echo Main] Preload found (cjs):', cjsPath);
    return cjsPath;
  }
  const mjsPath = join(__dirname, '../preload/index.mjs');
  if (existsSync(mjsPath)) {
    console.log('[Echo Main] Preload found (mjs):', mjsPath);
    return mjsPath;
  }
  const jsPath = join(__dirname, '../preload/index.js');
  console.log('[Echo Main] Preload fallback (js):', jsPath, 'exists:', existsSync(jsPath));
  return jsPath;
}

function getAppIcon(): Electron.NativeImage {
  const isLinux = process.platform === 'linux';
  const candidates = isLinux
    ? [
        join(__dirname, '../../resources/icon.png'),
        join(process.resourcesPath, 'resources/icon.png'),
        join(process.resourcesPath, 'icon.png'),
        join(app.getAppPath(), 'resources/icon.png'),
        join(__dirname, '../../resources/icon.ico'),
      ]
    : [
        join(__dirname, '../../resources/icon.ico'),
        join(__dirname, '../../resources/icon.png'),
        join(process.resourcesPath, 'resources/icon.ico'),
        join(process.resourcesPath, 'resources/icon.png'),
        join(process.resourcesPath, 'icon.ico'),
        join(process.resourcesPath, 'icon.png'),
        join(app.getAppPath(), 'resources/icon.ico'),
        join(app.getAppPath(), 'resources/icon.png'),
      ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      try {
        const icon = nativeImage.createFromPath(candidate);
        if (!icon.isEmpty()) {
          return icon;
        }
      } catch (err) {
        console.warn('[Echo Main] Error loading icon from:', candidate, err);
      }
    }
  }

  // 16x16 PNG fallback icon if files cannot be located
  return nativeImage.createFromBuffer(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAAXNSR0IArs4c6QAAAElEQVQ4T2Nk+M/wnwEHQEQY1UAMjAYg2QCkGD3k8BmA1IBRAwZcAE6n49MAl214NUA3eWjQ4wYgN4fQo8gYq0GjBshhAACd4iIRfF9RMAAAAABJRU5ErkJggg==',
      'base64',
    ),
  );
}

/** The browser would open underneath the always-on-top panels, so they are closed first. */
function openInBrowser(url: string): void {
  if (!overlay?.isAppWindow) void overlay?.close();
  void shell.openExternal(url);
}

function quitApp(): void {
  isQuitting = true;
  app.quit();
}

function createTray(): void {
  const icon = getAppIcon();
  tray = new Tray(icon);
  tray.setToolTip(profileName ? `${APP_NAME} (${profileName})` : APP_NAME);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `${APP_NAME} Aç`,
      click: () => {
        void overlay?.open();
      },
    },
    {
      label: 'Ayarlar',
      click: () => {
        void overlay?.open();
        mainWindow?.webContents.send('overlay:openSettings');
      },
    },
    { type: 'separator' },
    {
      label: 'Uygulamayı kapat',
      click: quitApp,
    },
  ]);

  tray.setContextMenu(contextMenu);
  // A double-click counts once, or Echo would open and close again.
  const isNewClick = createPressFilter();
  tray.on('click', () => {
    if (isNewClick(performance.now())) void overlay?.toggleFromTray();
  });
}

/** An ordinary window has a button of its own. */
function createTaskbarButton(controller: OverlayController): void {
  if (controller.isAppWindow) return;
  taskbarButton = new TaskbarButton({
    title: profileName ? `${APP_NAME} (${profileName})` : APP_NAME,
    icon: getAppIcon(),
    onClick: () => controller.toggle(),
    onClose: () => void controller.close(),
  });
  taskbarButton.setShown(controller.showInTaskbar);
}

const CRASH_WINDOW_MS = 60_000;
const MAX_CRASHES = 3;

/**
 * The window covers the whole screen while open, so a page that is gone or was replaced would
 * leave the user with an invisible wall in front of everything.
 */
function keepPageAlive(window: BrowserWindow): void {
  // A dropped file or a stray link must not replace the page.
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url)) event.preventDefault();
  });

  let crashes: number[] = [];
  window.webContents.on('render-process-gone', (_event, { reason }) => {
    if (isQuitting || reason === 'clean-exit') return;
    console.error('[Echo Main] The page is gone:', reason);
    musicPlayerManager.stop();
    panelWindows?.closeAll();
    void overlay?.close();
    const now = Date.now();
    crashes = [...crashes.filter((at) => now - at < CRASH_WINDOW_MS), now];
    if (crashes.length <= MAX_CRASHES) {
      window.webContents.reload();
      return;
    }
    crashes = [];
    dialog.showErrorBox(
      'Echo açılamıyor',
      'Echo art arda kapandı. Simge menüsünden Çıkış seçip yeniden başlat.',
    );
  });
}

/** The window of the panels over everything: without a frame, a background or a taskbar button. */
const overlayOptions = (): Electron.BrowserWindowConstructorOptions => ({
  width: 320,
  height: 320,
  frame: false,
  transparent: true,
  backgroundColor: '#00000000',
  hasShadow: false,
  resizable: false,
  maximizable: false,
  minimizable: false,
  fullscreenable: false,
  skipTaskbar: true,
  // A tool window has no Alt+Tab entry, although it is always shown.
  ...(process.platform === 'win32' ? { type: 'toolbar' } : {}),
});

function createWindow(): void {
  const isAppWindow = overlay?.isAppWindow ?? false;
  mainWindow = new BrowserWindow({
    ...(isAppWindow ? appWindowOptions(overlay?.appWindowPlace ?? null) : overlayOptions()),
    show: false,
    title: profileName ? `${APP_NAME} (${profileName})` : APP_NAME,
    icon: getAppIcon(),
    webPreferences: {
      preload: getPreloadPath(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false,
      // Full-screen video fills the overlay instead of resizing the transparent window.
      disableHtmlFullscreenWindowResize: !isAppWindow,
    },
  });

  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error('[Echo Main] PRELOAD SCRIPT ERROR at:', preloadPath, error);
  });

  overlay?.attach(mainWindow);
  const startHidden = wasUpdatedQuietly() || process.argv.includes(HIDDEN_ARG);
  const window = mainWindow;
  window.once('ready-to-show', () => {
    if (isAppWindow) {
      if (overlay?.appWindowPlace?.isMaximized) window.maximize();
      // Only in the taskbar, so that it never comes up over a game.
      if (startHidden) window.minimize();
      else void overlay?.open();
      return;
    }
    overlay?.showPassive();
    if (!startHidden) void overlay?.open();
  });

  // Closing returns to the passive widget; quitting is done from the tray
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      if (isAppWindow) window.hide();
      else void overlay?.close();
    }
  });

  panelWindows?.attach(mainWindow);

  const devUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined;
  const pageUrl = devUrl ?? pathToFileURL(join(__dirname, '../renderer/index.html')).toString();
  trustPage(mainWindow.webContents, pageUrl);
  keepPageAlive(mainWindow);
  void mainWindow.loadURL(pageUrl);

  initAutoUpdater(mainWindow);
  musicPlayerManager.init(mainWindow);
}

// Single Instance Lock (disabled or isolated when testing with custom profiles)
const gotTheLock = profileName ? true : app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    void overlay?.open();
  });

  app.on('before-quit', () => {
    isQuitting = true;
    taskbarButton?.setShown(false);
    musicPlayerManager.stop();
  });

  void app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.echo.app');

    // Grant media (microphone, camera, audio/video) permission for WebRTC voice chat
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (
        permission === 'media' ||
        permission === 'mediaKeySystem' ||
        permission === 'display-capture' ||
        permission === 'fullscreen' ||
        permission === 'notifications'
      ) {
        callback(true);
        return;
      }
      callback(false);
    });

    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      return (
        permission === 'media' || permission === 'mediaKeySystem' || permission === 'notifications'
      );
    });

    // Clean Electron/Echo tags from User-Agent to prevent YouTube from flagging embeds as automated bots
    const baseUa = session.defaultSession.getUserAgent();
    const cleanChromeUa = baseUa.replace(/Electron\/\S+\s*/g, '').replace(/Echo\/\S+\s*/g, '');
    session.defaultSession.setUserAgent(cleanChromeUa);

    // Block third-party ad networks at network level while preserving YouTube player integrity
    session.defaultSession.webRequest.onBeforeRequest(
      {
        urls: [
          '*://*.doubleclick.net/*',
          '*://*.googleads.g.doubleclick.net/*',
          '*://*.googlesyndication.com/*',
          '*://*.adservice.google.com/*',
          '*://static.doubleclick.net/*',
        ],
      },
      (_details, callback) => {
        callback({ cancel: true });
      },
    );

    // Ensure YouTube & Google Video requests always include valid Referer and Origin headers in Electron
    session.defaultSession.webRequest.onBeforeSendHeaders(
      {
        urls: [
          '*://*.googlevideo.com/*',
          '*://*.youtube.com/*',
          '*://*.youtube-nocookie.com/*',
          '*://*.ytimg.com/*',
        ],
      },
      (details, callback) => {
        details.requestHeaders['Referer'] = 'https://www.youtube.com/';
        details.requestHeaders['Origin'] = 'https://www.youtube.com';

        if (details.requestHeaders['User-Agent']) {
          details.requestHeaders['User-Agent'] = details.requestHeaders['User-Agent']
            .replace(/Electron\/\S+\s*/g, '')
            .replace(/Echo\/\S+\s*/g, '');
        }

        callback({ cancel: false, requestHeaders: details.requestHeaders });
      },
    );

    session.defaultSession.webRequest.onHeadersReceived(
      {
        urls: ['*://*.youtube.com/*', '*://*.youtube-nocookie.com/*'],
      },
      (details, callback) => {
        const responseHeaders = { ...details.responseHeaders };
        delete responseHeaders['x-frame-options'];
        delete responseHeaders['X-Frame-Options'];
        callback({ cancel: false, responseHeaders });
      },
    );

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window);
    });

    // Handle basic IPC for app info
    appIpc.handle('app:quit', quitApp);
    appIpc.handle('overlay:setAppWindow', (_, isOn: unknown) => {
      if (typeof isOn !== 'boolean' || !overlay || isOn === overlay.isAppWindow) return;
      overlay.saveAppWindow(isOn);
      restartApp(HIDDEN_ARG, quitApp);
    });

    appIpc.handle('overlay:setShowInTaskbar', (_, isOn: unknown) => {
      if (typeof isOn !== 'boolean') return;
      overlay?.saveShowInTaskbar(isOn);
      taskbarButton?.setShown(isOn);
    });

    appIpc.handle('app:get-info', () => {
      return {
        appName: APP_NAME,
        protocolVersion: PROTOCOL_VERSION,
        appVersion: app.getVersion(),
        platform: process.platform,
        electronVersion: process.versions.electron,
        chromeVersion: process.versions.chrome,
        nodeVersion: process.versions.node,
        arch: process.arch,
      };
    });

    // Handle Safe External Link Opening
    appIpc.handle('desktop:openExternal', async (_, { url }: { url: string }) => {
      try {
        const parsed = new URL(url);
        if (parsed.protocol === 'https:') {
          openInBrowser(url);
          return true;
        }
      } catch {
        // Invalid URL
      }
      return false;
    });

    registerIdentityIpc();

    // Handle Notification & Badge IPC
    appIpc.handle(
      'desktop:notify',
      (_, { title, body, silent }: { title: string; body: string; silent?: boolean }) => {
        if (Notification.isSupported()) {
          const notification = new Notification({
            title,
            body,
            silent: Boolean(silent),
          });
          notification.on('click', () => {
            void overlay?.open();
          });
          notification.show();
        }
        return true;
      },
    );

    appIpc.handle('desktop:setBadge', (_, { count }: { count: number }) => {
      if (app.setBadgeCount) {
        app.setBadgeCount(count);
      }
      return true;
    });

    appIpc.handle('desktop:copyToClipboard', (_, { text }: { text: string }) => {
      clipboard.writeText(text);
      return true;
    });

    // Handle Desktop Capturer for Screen Sharing
    appIpc.handle('desktop:getSources', async () => {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: true,
      });

      return sources.map((s) => ({
        id: s.id,
        name: s.name,
        thumbnailDataUrl: s.thumbnail.toDataURL(),
        appIconDataUrl: s.appIcon ? s.appIcon.toDataURL() : null,
        isScreen: s.id.startsWith('screen:'),
      }));
    });

    // Handle Screen Stream Recording Save Dialog & File Write
    appIpc.handle(
      'recording:saveFile',
      async (_, { defaultName, buffer }: { defaultName: string; buffer: Uint8Array }) => {
        if (!mainWindow) return { canceled: true, filePath: null };
        try {
          const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
            title: 'Ekran Kaydını Kaydet',
            defaultPath: defaultName || `Echo-Kayit-${Date.now()}.webm`,
            filters: [
              { name: 'WebM Video (*.webm)', extensions: ['webm'] },
              { name: 'Tüm Dosyalar (*.*)', extensions: ['*'] },
            ],
          });

          if (canceled || !filePath) {
            return { canceled: true, filePath: null };
          }

          await fsPromises.writeFile(filePath, Buffer.from(buffer));
          return { canceled: false, filePath };
        } catch (error) {
          console.error('[Echo Recording] Kayıt dosyası kaydedilemedi:', error);
          return { canceled: false, filePath: null, error: String(error) };
        }
      },
    );

    initAutoStart(!profileName);
    overlay = new OverlayController();
    panelWindows = new PanelWindows(overlay, openInBrowser);
    registerEditIpc();
    registerFileIpc();
    createTray();
    createWindow();
    createTaskbarButton(overlay);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

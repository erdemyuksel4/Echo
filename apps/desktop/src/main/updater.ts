import { appendFileSync, existsSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { is } from '@electron-toolkit/utils';
import { appIpc } from './appIpc';

const MAX_LOG_BYTES = 512 * 1024;

let targetWindow: BrowserWindow | null = null;
let isInitialized = false;

const FIRST_RETRY_MS = 5 * 60_000;
const MAX_RETRY_MS = 60 * 60_000;
let retryDelay = FIRST_RETRY_MS;
let retryTimer: NodeJS.Timeout | null = null;

/** Nothing checks at intervals, so a failed check or download has to be tried again. */
function retryLater(): void {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void checkForUpdate();
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
}

function stopRetrying(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  retryDelay = FIRST_RETRY_MS;
}

const quietMarkPath = (): string => join(app.getPath('userData'), 'quiet-update');

/** True once after an update that installed itself: nobody asked for the panels to open. */
export function wasUpdatedQuietly(): boolean {
  const isMarked = existsSync(quietMarkPath());
  if (isMarked) rmSync(quietMarkPath(), { force: true });
  return isMarked;
}

function install(): void {
  if (targetWindow && !targetWindow.isDestroyed()) targetWindow.removeAllListeners('close');
  // Silent, without the installer's window; Echo starts again afterwards.
  autoUpdater.quitAndInstall(true, true);
}

function getUpdaterLogPath(): string {
  try {
    return join(app.getPath('userData'), 'updater.log');
  } catch {
    return join(process.cwd(), 'updater.log');
  }
}

function writeLog(level: string, message: string): void {
  try {
    const path = getUpdaterLogPath();
    // One earlier file is kept, so the log never grows past twice this size.
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES) {
      renameSync(path, `${path}.old`);
    }
    appendFileSync(path, `[${new Date().toISOString()}] [${level}] ${message}\n`, 'utf8');
  } catch {
    // Ignore logging failure
  }
}

const updaterLogger = {
  info: (msg: string): void => {
    console.log('[Echo Updater]', msg);
    writeLog('INFO', msg);
  },
  warn: (msg: string): void => {
    console.warn('[Echo Updater]', msg);
    writeLog('WARN', msg);
  },
  error: (msg: string): void => {
    console.error('[Echo Updater]', msg);
    writeLog('ERROR', msg);
  },
  debug: (msg: string): void => {
    writeLog('DEBUG', msg);
  },
};

// Configure autoUpdater
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.disableWebInstaller = true;
autoUpdater.disableDifferentialDownload = false;
autoUpdater.logger = updaterLogger;

// Use GitHub provider so electron-updater can resolve both current and old version blockmaps by tag:
// e.g. /releases/download/v0.1.48/... and /releases/download/v0.1.47/....blockmap
// This enables true differential (delta) updates (~1-5MB instead of full ~86MB installer).
autoUpdater.setFeedURL({
  provider: 'github',
  owner: 'erdemyuksel4',
  repo: 'Echo',
});

export async function checkForUpdate(): Promise<{ available: boolean; version?: string }> {
  const currentVersion = app.getVersion();
  console.log(`[Echo Updater] Checking for updates (current version: v${currentVersion})...`);

  if (!app.isPackaged || is.dev) {
    console.log('[Echo Updater] Skipped update check in development/unpackaged mode.');
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'not-available',
        version: currentVersion,
      });
    }
    return { available: false, version: currentVersion };
  }

  if (targetWindow && !targetWindow.isDestroyed()) {
    targetWindow.webContents.send('updater:status', { status: 'checking' });
  }

  try {
    const result = await autoUpdater.checkForUpdates();
    const updateInfo = result?.updateInfo;
    if (updateInfo) {
      return {
        available: updateInfo.version !== currentVersion,
        version: updateInfo.version,
      };
    }
    return { available: false, version: currentVersion };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.warn('[Echo Updater] Check for updates failed:', errorMsg);
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'error',
        error: errorMsg,
      });
    }
    return { available: false };
  }
}

export function initAutoUpdater(window: BrowserWindow): void {
  targetWindow = window;

  if (isInitialized) {
    return;
  }
  isInitialized = true;

  autoUpdater.on('checking-for-update', () => {
    writeLog('INFO', 'Checking for update...');
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', { status: 'checking' });
    }
  });

  autoUpdater.on('update-available', (info) => {
    writeLog('INFO', `Update available: v${info.version}`);
    const releaseNotes =
      typeof info.releaseNotes === 'string'
        ? info.releaseNotes
        : Array.isArray(info.releaseNotes)
          ? info.releaseNotes.map((n) => (typeof n === 'string' ? n : n.note)).join('\n')
          : undefined;

    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'available',
        version: info.version,
      });
      targetWindow.webContents.send('updater:available', {
        version: info.version,
        releaseNotes,
      });
    }
  });

  autoUpdater.on('update-not-available', (info) => {
    stopRetrying();
    writeLog('INFO', `App is up to date: v${info.version}`);
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'not-available',
        version: info.version,
      });
    }
  });

  autoUpdater.on('download-progress', (progressObj) => {
    const percent = Math.round(progressObj.percent);
    const bytesPerSecond = Math.round(progressObj.bytesPerSecond);
    const transferred = progressObj.transferred;
    const total = progressObj.total;

    writeLog(
      'PROGRESS',
      `Progress: ${percent}% (${(transferred / (1024 * 1024)).toFixed(2)}MB / ${(total / (1024 * 1024)).toFixed(2)}MB) at ${(bytesPerSecond / 1024).toFixed(0)} KB/s`
    );

    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'downloading',
        percent,
      });
      targetWindow.webContents.send('updater:progress', {
        percent,
        bytesPerSecond,
        transferred,
        total,
      });
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    stopRetrying();
    writeLog('INFO', `Update downloaded successfully: v${info.version}`);
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'downloaded',
        version: info.version,
      });
      targetWindow.webContents.send('updater:downloaded', {
        version: info.version,
      });
    }
  });

  autoUpdater.on('error', (err) => {
    retryLater();
    writeLog('ERROR', `AutoUpdater error: ${err.message} \n${err.stack || ''}`);
    if (targetWindow && !targetWindow.isDestroyed()) {
      targetWindow.webContents.send('updater:status', {
        status: 'error',
        error: err.message,
      });
    }
  });

  // IPC Handlers
  appIpc.handle('updater:check', async () => {
    return await checkForUpdate();
  });

  appIpc.handle('updater:download', async () => {
    if (!app.isPackaged || is.dev) return null;
    try {
      return await autoUpdater.downloadUpdate();
    } catch (err) {
      console.warn('[Echo Updater] Manual downloadUpdate failed:', err);
      return null;
    }
  });

  appIpc.handle('updater:install', () => {
    if (!app.isPackaged || is.dev) {
      console.log('[Echo Updater] Skipped quitAndInstall in development mode.');
      return;
    }
    console.log('[Echo Updater] Installing update and restarting...');
    install();
  });

  appIpc.handle('updater:installQuietly', () => {
    // Linux packages ask for the password, which must not appear out of nowhere.
    if (!app.isPackaged || is.dev || process.platform !== 'win32') return;
    writeLog('INFO', 'Nobody is using Echo, installing the update.');
    try {
      writeFileSync(quietMarkPath(), '');
    } catch {
      // The panels then open after the restart
    }
    install();
  });

  // Background check on startup if packaged
  if (!is.dev && app.isPackaged) {
    setTimeout(() => {
      void checkForUpdate().catch((err) => {
        console.warn('[Echo Updater] Initial background check failed:', err);
      });
    }, 2500);
  }
}


import { BrowserWindow, session } from 'electron';
import type { PlaylistContent } from '@echo/shared';
import { appIpc } from './appIpc';
import { readPlaylistPage } from './playlistPage';
import {
  INSTALL_SCRIPT,
  handleSignalScript,
  loadVideoScript,
  removePeerScript,
  setStateScript,
} from './musicPlayerScripts';

const MAX_PENDING_SIGNALS = 200;
const PLAYLIST_TIMEOUT_MS = 15_000;
const VIDEO_ID = /^[\w-]{1,64}$/;

interface PendingSignal {
  fromUserId: string;
  signal: unknown;
  iceServers?: unknown[];
}

class MusicPlayerManager {
  private playerWindow: BrowserWindow | null = null;
  private currentTrackId: string | null = null;
  private volume: number = 75;
  private isMuted: boolean = false;
  private isPaused: boolean = false;
  private mainWindow: BrowserWindow | null = null;
  private isAdCurrentlyActive: boolean = false;
  private isPageReady: boolean = false;
  /** Signals from listeners that arrived before the player page could handle them. */
  private pendingSignals: PendingSignal[] = [];

  public init(mainWindow: BrowserWindow): void {
    this.mainWindow = mainWindow;

    // Block known YouTube and Google ad network requests to eliminate ads at network layer
    const adFilterPatterns = [
      '*://*.doubleclick.net/*',
      '*://*.googleadservices.com/*',
      '*://*.googlesyndication.com/*',
      '*://*.youtube.com/pagead/*',
      '*://*.youtube.com/api/stats/ads*',
      '*://*.youtube.com/get_midroll_info*',
      '*://static.doubleclick.net/*',
      '*://securepubads.g.doubleclick.net/*',
      '*://*.youtube.com/youtubei/v1/player/ad_break*',
    ];
    try {
      const ytSession = session.fromPartition('persist:youtube');
      // The player needs none of the camera, microphone, location or notification permissions.
      ytSession.setPermissionRequestHandler((_contents, permission, callback) =>
        callback(permission === 'mediaKeySystem'),
      );
      ytSession.setPermissionCheckHandler((_contents, permission) => permission === 'mediaKeySystem');
      ytSession.webRequest.onBeforeRequest({ urls: adFilterPatterns }, (_details, callback) => {
        callback({ cancel: true });
      });
    } catch (e) {
      console.warn('[MusicPlayer] Failed to register ad network filter:', e);
    }

    appIpc.handle(
      'music:loadTrack',
      async (_, { videoId, startSeconds = 0 }: { videoId: string; startSeconds?: number }) => {
        this.playTrack(videoId, startSeconds);
        return true;
      },
    );

    appIpc.handle('music:openPlaylist', (_, listId: unknown) => this.openPlaylist(listId));

    appIpc.handle('music:pause', async () => {
      this.isPaused = true;
      this.syncPage();
      return true;
    });

    appIpc.handle('music:resume', async () => {
      this.isPaused = false;
      this.syncPage();
      return true;
    });

    appIpc.handle('music:seek', async (_, { seconds }: { seconds: number }) => {
      this.syncPage(Math.max(0, seconds));
      return true;
    });

    appIpc.handle(
      'music:setVolume',
      async (_, { volume, isMuted }: { volume: number; isMuted: boolean }) => {
        this.volume = Math.max(0, Math.min(100, volume));
        this.isMuted = isMuted;
        this.applyLocalMute();
        this.syncPage();
        return true;
      },
    );

    appIpc.handle('music:stop', async () => {
      this.stop();
      return true;
    });

    // Google / YouTube Login
    appIpc.handle('music:loginGoogle', async () => {
      return await this.openGoogleLoginWindow();
    });

    // Check YouTube Auth status
    appIpc.handle('music:checkAuth', async () => {
      return await this.checkYouTubeAuth();
    });

    // Logout from YouTube / Google
    appIpc.handle('music:logoutGoogle', async () => {
      return await this.logoutYouTube();
    });

    // WebRTC Bot Streaming signals for Echo Müzik [BOT]
    appIpc.handle(
      'music:handleBotSignal',
      async (
        _,
        {
          fromUserId,
          signal,
          iceServers,
        }: {
          fromUserId: string;
          signal: unknown;
          iceServers?: unknown[];
        },
      ) => {
        return this.handleBotSignal(fromUserId, signal, iceServers);
      },
    );

    appIpc.handle('music:removeBotPeer', async (_, { userId }: { userId: string }) => {
      return this.removeBotPeer(userId);
    });
  }

  /** Read here, not on the server, so that somebody signed in can open their own private lists. */
  private async openPlaylist(listId: unknown): Promise<PlaylistContent | null> {
    if (typeof listId !== 'string' || !/^[\w-]{2,64}$/.test(listId)) return null;
    try {
      const response = await session
        .fromPartition('persist:youtube')
        .fetch(`https://www.youtube.com/playlist?list=${listId}`, {
          headers: { 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.7' },
          signal: AbortSignal.timeout(PLAYLIST_TIMEOUT_MS),
        });
      return response.ok ? readPlaylistPage(await response.text()) : null;
    } catch (error) {
      console.warn('[MusicPlayer] Playlist could not be opened:', error);
      return null;
    }
  }

  private async checkYouTubeAuth(): Promise<{ isLoggedIn: boolean }> {
    try {
      const sess = session.fromPartition('persist:youtube');
      const cookies = await sess.cookies.get({ domain: '.youtube.com' });
      const hasAuth = cookies.some(
        (c) => c.name === 'LOGIN_INFO' || c.name === 'SAPISID' || c.name === 'SID'
      );
      return { isLoggedIn: hasAuth };
    } catch {
      return { isLoggedIn: false };
    }
  }

  private async logoutYouTube(): Promise<boolean> {
    try {
      const sess = session.fromPartition('persist:youtube');
      await sess.clearStorageData();
      if (this.playerWindow && !this.playerWindow.isDestroyed()) {
        this.playerWindow.webContents.reload();
      }
      return true;
    } catch {
      return false;
    }
  }

  private openGoogleLoginWindow(): Promise<boolean> {
    return new Promise((resolve) => {
      const loginWin = new BrowserWindow({
        width: 520,
        height: 680,
        title: 'YouTube / Google Girişi',
        parent: this.mainWindow || undefined,
        modal: true,
        autoHideMenuBar: true,
        webPreferences: {
          partition: 'persist:youtube',
          contextIsolation: true,
          sandbox: true,
        },
      });

      loginWin.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fwww.youtube.com%2F');

      loginWin.on('close', async () => {
        const auth = await this.checkYouTubeAuth();
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('music:onAuthChange', auth);
        }
        resolve(auth.isLoggedIn);
      });
    });
  }

  private injectAdBlockingStyles(): void {
    if (!this.playerWindow || this.playerWindow.isDestroyed()) return;
    const css = `
      .ytp-ad-overlay-container,
      .ytp-ad-message-container,
      .ytp-ad-action-interstitial,
      .ytp-ad-player-overlay,
      .ytp-ad-player-overlay-layout,
      .ytp-ad-progress,
      .ytp-ad-progress-list,
      #player-ads,
      ytd-ad-slot-renderer,
      ytd-in-feed-ad-layout-renderer,
      ytd-banner-promo-renderer,
      ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"] {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `;
    try {
      void this.playerWindow.webContents.insertCSS(css);
    } catch {
      // Ignore
    }
  }

  private ensurePlayerWindow(): BrowserWindow {
    if (this.playerWindow && !this.playerWindow.isDestroyed()) {
      return this.playerWindow;
    }

    this.playerWindow = new BrowserWindow({
      width: 600,
      height: 400,
      x: -9999,
      y: -9999,
      show: true, // Visible to Chromium engine so compositor & audio decode run, placed offscreen
      focusable: false,
      skipTaskbar: true,
      webPreferences: {
        partition: 'persist:youtube',
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    });

    const { webContents } = this.playerWindow;
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    webContents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) this.isPageReady = false;
    });
    webContents.on('dom-ready', () => this.preparePage());
    webContents.on('did-finish-load', () => this.preparePage());

    this.playerWindow.webContents.on('console-message', (_event, _level, message) => {
      if (message === '__ECHO_AD__:true') {
        if (!this.isAdCurrentlyActive) {
          this.isAdCurrentlyActive = true;
          this.applyLocalMute();
          if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('music:onAdState', { isAd: true });
          }
        }
      } else if (message === '__ECHO_AD__:false') {
        if (this.isAdCurrentlyActive) {
          this.isAdCurrentlyActive = false;
          this.applyLocalMute();
          if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('music:onAdState', { isAd: false });
          }
        }
      } else if (message === '__ECHO_ENDED__') {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('music:onEnded');
        }
      } else if (message.startsWith('__ECHO_BOT_SIGNAL__:')) {
        try {
          const raw = message.slice('__ECHO_BOT_SIGNAL__:'.length);
          const data = JSON.parse(raw);
          if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('music:onBotSignal', data);
          }
        } catch (e) {
          console.warn('[Echo MusicPlayer] Failed to parse bot signal:', e);
        }
      }
    });

    return this.playerWindow;
  }

  private preparePage(): void {
    this.injectAdBlockingStyles();
    this.isPageReady = true;
    this.executeJs(INSTALL_SCRIPT);
    this.syncPage();
    const signals = this.pendingSignals;
    this.pendingSignals = [];
    for (const { fromUserId, signal, iceServers } of signals) {
      this.executeJs(handleSignalScript(fromUserId, signal, iceServers));
    }
  }

  /** Mutes this computer only; the listeners' copy is captured before this point. */
  private applyLocalMute(): void {
    if (!this.playerWindow || this.playerWindow.isDestroyed()) return;
    const isSilent = this.isMuted || this.volume === 0 || this.isAdCurrentlyActive;
    this.playerWindow.webContents.setAudioMuted(isSilent);
  }

  private syncPage(seekSeconds?: number): void {
    this.executeJs(setStateScript({ paused: this.isPaused, volume: this.volume }, seekSeconds));
  }

  public handleBotSignal(fromUserId: string, signal: unknown, iceServers?: unknown[]): boolean {
    if (this.isPageReady) {
      this.executeJs(handleSignalScript(fromUserId, signal, iceServers));
      return true;
    }
    const isOffer = (signal as { type?: unknown } | null)?.type === 'offer';
    // A new offer replaces the earlier attempt of the same listener.
    if (isOffer) this.forgetPendingSignals(fromUserId);
    if (this.pendingSignals.length < MAX_PENDING_SIGNALS) {
      this.pendingSignals.push({ fromUserId, signal, iceServers });
    }
    return true;
  }

  private forgetPendingSignals(userId: string): void {
    this.pendingSignals = this.pendingSignals.filter((s) => s.fromUserId !== userId);
  }

  public removeBotPeer(userId: string): boolean {
    this.forgetPendingSignals(userId);
    this.executeJs(removePeerScript(userId));
    return true;
  }

  private playTrack(videoId: string, startSeconds: number): void {
    if (!VIDEO_ID.test(videoId)) return;
    this.isPaused = false;
    this.isAdCurrentlyActive = false;
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('music:onAdState', { isAd: false });
    }

    if (this.currentTrackId === videoId && this.playerWindow && !this.playerWindow.isDestroyed()) {
      // Same track, seek and resume
      this.syncPage(startSeconds);
      return;
    }

    this.currentTrackId = videoId;
    const start = Math.max(0, Math.floor(startSeconds));
    const win = this.ensurePlayerWindow();
    this.applyLocalMute();
    const loadPage = (): void => {
      const time = start > 0 ? `&t=${start}s` : '';
      void win.loadURL(`https://www.youtube.com/watch?v=${videoId}${time}`).catch(() => {});
    };
    if (!this.isPageReady) {
      loadPage();
      return;
    }
    void win.webContents
      .executeJavaScript(loadVideoScript(videoId, start))
      .catch(() => false)
      .then((isLoaded: unknown) => {
        if (win.isDestroyed() || this.currentTrackId !== videoId) return;
        if (isLoaded === true) this.syncPage();
        else loadPage();
      });
  }

  private executeJs(code: string): void {
    if (this.playerWindow && !this.playerWindow.isDestroyed()) {
      void this.playerWindow.webContents.executeJavaScript(code).catch(() => {});
    }
  }

  public stop(): void {
    this.isPaused = false;
    this.currentTrackId = null;
    this.isAdCurrentlyActive = false;
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('music:onAdState', { isAd: false });
    }
    this.isPageReady = false;
    this.pendingSignals = [];
    if (this.playerWindow && !this.playerWindow.isDestroyed()) this.playerWindow.destroy();
    this.playerWindow = null;
  }
}

export const musicPlayerManager = new MusicPlayerManager();

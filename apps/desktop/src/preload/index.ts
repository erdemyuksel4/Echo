import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  PlaylistContent,
  UserProfile,
  Download,
  FileGrant,
  FileRequest,
  SharedFile,
  ScreenShareSource,
  IdentityState,
  SealedIdentity,
  OverlayPlacement,
  OverlayState,
  HotkeyResult,
  KeyBinding,
  ShortcutAction,
  OverlayWidgetSize,
  PanelId,
  ClientKeysPublishPayload,
  ClientKeysSharePayload,
  CreateKeyRequest,
  OpenRequest,
  SealRequest,
  SealedBody,
  ShareKeysRequest,
  TakeKeysRequest,
} from '@echo/shared';

export interface AppInfo {
  appName: string;
  protocolVersion: number;
  appVersion: string;
  platform: string;
  electronVersion?: string;
  chromeVersion?: string;
  nodeVersion?: string;
  arch?: string;
}

export interface StoredIdentityProfile extends UserProfile {
  publicKeyHex: string;
}

export interface SignedAuthResult {
  sig: string;
  pubkey: string;
  userId: string;
}

export interface EchoApi {
  getAppInfo: () => Promise<AppInfo>;
  /** Ends Echo completely, unlike closing the panels. */
  quit: () => Promise<void>;
  getIdentityState: () => Promise<IdentityState>;
  createIdentity: (displayName: string, avatarColor: string) => Promise<StoredIdentityProfile>;
  /** Starts waiting for another device's account; the answer is the key to encrypt it for. */
  startDeviceLink: () => Promise<string>;
  finishDeviceLink: (sealed: SealedIdentity) => Promise<StoredIdentityProfile>;
  /** The account, readable only by the device behind this key. */
  sealIdentityFor: (publicKeyHex: string) => Promise<SealedIdentity | null>;
  renameIdentity: (displayName: string) => Promise<StoredIdentityProfile | null>;
  signAuth: (targetId: string, timestamp: number) => Promise<SignedAuthResult | null>;
  signPayload: (payload: string) => Promise<SignedAuthResult | null>;
  /** Encrypted messages. The keys never leave the main process. */
  e2ee: {
    takeKeys: (request: TakeKeysRequest) => Promise<{ broken: string[]; hasNew: boolean }>;
    createKey: (request: CreateKeyRequest) => Promise<ClientKeysPublishPayload | null>;
    shareKeys: (request: ShareKeysRequest) => Promise<ClientKeysSharePayload | null>;
    /** Null in place of every message that cannot be read. */
    open: (requests: OpenRequest) => Promise<(SealedBody | null)[]>;
    /** Not used for writing yet: first every installed version has to be able to read. */
    seal: (request: SealRequest) => Promise<string | null>;
  };
  showNotification: (options: {
    title: string;
    body: string;
    silent?: boolean;
  }) => Promise<boolean>;
  setBadgeCount: (count: number) => Promise<boolean>;
  copyToClipboard: (text: string) => Promise<boolean>;
  openExternal: (url: string) => Promise<boolean>;
  getDesktopSources: () => Promise<ScreenShareSource[]>;
  getLoginItemSettings: () => Promise<{ openAtLogin: boolean }>;
  setLoginItemSettings: (openAtLogin: boolean) => Promise<boolean>;
  /** Answers with the newest version that can be downloaded. */
  checkForUpdates: () => Promise<{ available: boolean; version?: string }>;
  downloadUpdate: () => Promise<void>;
  quitAndInstall: () => void;
  /** Installs and starts again without opening the panels. */
  installUpdateQuietly: () => void;
  onUpdateStatus: (
    cb: (data: { status: string; version?: string; error?: string }) => void,
  ) => () => void;
  onUpdateAvailable: (cb: (info: { version: string; releaseNotes?: string }) => void) => () => void;
  onUpdateProgress: (
    cb: (progress: {
      percent: number;
      bytesPerSecond: number;
      transferred?: number;
      total?: number;
    }) => void,
  ) => () => void;
  onUpdateDownloaded: (cb: (info: { version: string }) => void) => () => void;
  saveRecordedVideo: (options: {
    defaultName?: string;
    buffer: Uint8Array;
  }) => Promise<{ canceled: boolean; filePath: string | null; error?: string }>;
  overlay: {
    getState: () => Promise<OverlayState>;
    onState: (cb: (state: OverlayState) => void) => () => void;
    onOpenSettings: (cb: () => void) => () => void;
    /** The window is about to change its size and nothing may be visible meanwhile. */
    onClear: (cb: () => void) => () => void;
    notifyRendered: () => Promise<void>;
    open: () => Promise<void>;
    close: () => Promise<void>;
    setClickThrough: (isOn: boolean) => Promise<void>;
    setShowInTaskbar: (isOn: boolean) => Promise<void>;
    /** Starts Echo again as an ordinary window, or as an overlay. */
    setAppWindow: (isOn: boolean) => Promise<void>;
    setPointerOverEmpty: (isEmpty: boolean) => void;
    /** Where the pointer is while the window lets clicks through. */
    onPointer: (callback: (point: { x: number; y: number }) => void) => () => void;
    setWidgetSize: (size: OverlayWidgetSize) => Promise<void>;
    setPlacement: (placement: OverlayPlacement) => Promise<void>;
    setOpenKey: (binding: KeyBinding) => Promise<HotkeyResult>;
    /** The key that opens Echo was pressed, where Windows does not reserve it. */
    onOpenKey: (cb: () => void) => () => void;
    setShortcut: (action: ShortcutAction, binding: KeyBinding | null) => Promise<HotkeyResult>;
    suspendHotkeys: (isSuspended: boolean) => Promise<void>;
    onShortcut: (cb: (action: ShortcutAction) => void) => () => void;
    /** The combination that transmits while held, or null when none is needed. */
    setPushToTalk: (combo: string | null) => Promise<void>;
    onPushToTalk: (cb: (isHeld: boolean) => void) => () => void;
    onPushToMute: (cb: (isHeld: boolean) => void) => () => void;
    setIntroSeen: () => Promise<void>;
  };
  files: {
    list: () => Promise<{ shares: SharedFile[]; downloads: Download[] }>;
    /** Null when the file is empty or not on this computer. */
    share: (file: File, groupId: string) => Promise<SharedFile | null>;
    grant: (id: string, userId: string, grant: FileGrant) => Promise<void>;
    unshare: (id: string) => Promise<void>;
    read: (
      id: string,
      index: number,
    ) => Promise<{ bytes: Uint8Array<ArrayBuffer>; hash: string } | 'gone' | 'changed'>;
    /** Starts a download or continues the one there is. */
    start: (request: FileRequest) => Promise<Download | 'noSpace'>;
    /** Null when the piece was not stored. */
    write: (
      key: string,
      index: number,
      bytes: Uint8Array,
      hash: string,
    ) => Promise<Download | null>;
    pause: (key: string) => Promise<Download | null>;
    rest: (key: string) => Promise<void>;
    cancel: (key: string) => Promise<void>;
    show: (key: string) => Promise<boolean>;
  };
  edit: {
    run: (command: 'cut' | 'copy' | 'paste' | 'selectAll') => Promise<void>;
    copyImage: (png: Uint8Array) => Promise<boolean>;
    saveImage: (name: string, bytes: Uint8Array) => Promise<boolean>;
  };
  panel: {
    dragStart: (id: PanelId) => void;
    dragMove: () => void;
    dragEnd: () => void;
    resetPlace: (id: PanelId) => Promise<void>;
    onDock: (callback: (id: PanelId) => void) => () => void;
    onMenu: (callback: (id: PanelId, point: { x: number; y: number }) => void) => () => void;
  };
  music: {
    loadTrack: (videoId: string, startSeconds?: number) => Promise<boolean>;
    /** The songs of a YouTube playlist, or null when it cannot be opened. */
    openPlaylist: (listId: string) => Promise<PlaylistContent | null>;
    pause: () => Promise<boolean>;
    resume: () => Promise<boolean>;
    seek: (seconds: number) => Promise<boolean>;
    setVolume: (volume: number, isMuted: boolean) => Promise<boolean>;
    stop: () => Promise<boolean>;
    onEnded: (cb: () => void) => () => void;
    loginGoogle: () => Promise<boolean>;
    checkAuth: () => Promise<{ isLoggedIn: boolean }>;
    logoutGoogle: () => Promise<boolean>;
    onAuthChange: (cb: (auth: { isLoggedIn: boolean }) => void) => () => void;
    onAdState: (cb: (data: { isAd: boolean }) => void) => () => void;
    handleBotSignal: (
      fromUserId: string,
      signal: unknown,
      iceServers?: unknown[],
    ) => Promise<boolean>;
    removeBotPeer: (userId: string) => Promise<boolean>;
    onBotSignal: (cb: (data: { toUserId: string; signal: unknown }) => void) => () => void;
  };
}

const echoApi: EchoApi = {
  quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
  getAppInfo: (): Promise<AppInfo> => {
    return ipcRenderer.invoke('app:get-info');
  },
  getIdentityState: () => ipcRenderer.invoke('identity:getState'),
  createIdentity: (displayName: string, avatarColor: string): Promise<StoredIdentityProfile> => {
    return ipcRenderer.invoke('identity:create', { displayName, avatarColor });
  },
  startDeviceLink: () => ipcRenderer.invoke('identity:startLink'),
  finishDeviceLink: (sealed) => ipcRenderer.invoke('identity:finishLink', sealed),
  sealIdentityFor: (publicKeyHex) => ipcRenderer.invoke('identity:sealFor', publicKeyHex),
  renameIdentity: (displayName) => ipcRenderer.invoke('identity:rename', displayName),
  signAuth: (targetId: string, timestamp: number): Promise<SignedAuthResult | null> => {
    return ipcRenderer.invoke('identity:signAuth', { targetId, timestamp });
  },
  signPayload: (payload: string): Promise<SignedAuthResult | null> => {
    return ipcRenderer.invoke('identity:signPayload', { payload });
  },
  e2ee: {
    takeKeys: (request) => ipcRenderer.invoke('e2ee:takeKeys', request),
    createKey: (request) => ipcRenderer.invoke('e2ee:createKey', request),
    shareKeys: (request) => ipcRenderer.invoke('e2ee:shareKeys', request),
    open: (requests) => ipcRenderer.invoke('e2ee:open', requests),
    seal: (request) => ipcRenderer.invoke('e2ee:seal', request),
  },
  showNotification: (options: {
    title: string;
    body: string;
    silent?: boolean;
  }): Promise<boolean> => {
    return ipcRenderer.invoke('desktop:notify', options);
  },
  setBadgeCount: (count: number): Promise<boolean> => {
    return ipcRenderer.invoke('desktop:setBadge', { count });
  },
  copyToClipboard: (text: string): Promise<boolean> => {
    return ipcRenderer.invoke('desktop:copyToClipboard', { text });
  },
  openExternal: (url: string): Promise<boolean> => {
    return ipcRenderer.invoke('desktop:openExternal', { url });
  },
  getDesktopSources: (): Promise<ScreenShareSource[]> => {
    return ipcRenderer.invoke('desktop:getSources');
  },
  getLoginItemSettings: (): Promise<{ openAtLogin: boolean }> => {
    return ipcRenderer.invoke('desktop:getLoginItemSettings');
  },
  setLoginItemSettings: (openAtLogin: boolean): Promise<boolean> => {
    return ipcRenderer.invoke('desktop:setLoginItemSettings', { openAtLogin });
  },
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: async (): Promise<void> => {
    await ipcRenderer.invoke('updater:download');
  },
  quitAndInstall: (): void => {
    void ipcRenderer.invoke('updater:install');
  },
  installUpdateQuietly: (): void => {
    void ipcRenderer.invoke('updater:installQuietly');
  },
  onUpdateStatus: (
    cb: (data: { status: string; version?: string; error?: string }) => void,
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      data: { status: string; version?: string; error?: string },
    ): void => {
      cb(data);
    };
    ipcRenderer.on('updater:status', handler);
    return () => {
      ipcRenderer.removeListener('updater:status', handler);
    };
  },
  onUpdateAvailable: (
    cb: (info: { version: string; releaseNotes?: string }) => void,
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      info: { version: string; releaseNotes?: string },
    ): void => {
      cb(info);
    };
    ipcRenderer.on('updater:available', handler);
    return () => {
      ipcRenderer.removeListener('updater:available', handler);
    };
  },
  onUpdateProgress: (
    cb: (progress: {
      percent: number;
      bytesPerSecond: number;
      transferred?: number;
      total?: number;
    }) => void,
  ): (() => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: {
        percent: number;
        bytesPerSecond: number;
        transferred?: number;
        total?: number;
      },
    ): void => {
      cb(progress);
    };
    ipcRenderer.on('updater:progress', handler);
    return () => {
      ipcRenderer.removeListener('updater:progress', handler);
    };
  },
  onUpdateDownloaded: (cb: (info: { version: string }) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, info: { version: string }): void => {
      cb(info);
    };
    ipcRenderer.on('updater:downloaded', handler);
    return () => {
      ipcRenderer.removeListener('updater:downloaded', handler);
    };
  },
  saveRecordedVideo: (options: {
    defaultName?: string;
    buffer: Uint8Array;
  }): Promise<{ canceled: boolean; filePath: string | null; error?: string }> => {
    return ipcRenderer.invoke('recording:saveFile', options);
  },
  overlay: {
    getState: () => ipcRenderer.invoke('overlay:getState'),
    onState: (cb) => {
      const handler = (_event: Electron.IpcRendererEvent, state: OverlayState): void => cb(state);
      ipcRenderer.on('overlay:state', handler);
      return () => {
        ipcRenderer.removeListener('overlay:state', handler);
      };
    },
    onOpenSettings: (cb) => {
      const handler = (): void => cb();
      ipcRenderer.on('overlay:openSettings', handler);
      return () => {
        ipcRenderer.removeListener('overlay:openSettings', handler);
      };
    },
    onClear: (cb) => {
      const handler = (): void => cb();
      ipcRenderer.on('overlay:clear', handler);
      return () => {
        ipcRenderer.removeListener('overlay:clear', handler);
      };
    },
    notifyRendered: () => ipcRenderer.invoke('overlay:rendered'),
    open: () => ipcRenderer.invoke('overlay:open'),
    close: () => ipcRenderer.invoke('overlay:close'),
    setAppWindow: (isOn) => ipcRenderer.invoke('overlay:setAppWindow', isOn),
    setShowInTaskbar: (isOn) => ipcRenderer.invoke('overlay:setShowInTaskbar', isOn),
    setClickThrough: (isOn) => ipcRenderer.invoke('overlay:setClickThrough', isOn),
    onPointer: (callback) => {
      const listener = (_: Electron.IpcRendererEvent, point: { x: number; y: number }): void =>
        callback(point);
      ipcRenderer.on('overlay:pointer', listener);
      return () => ipcRenderer.removeListener('overlay:pointer', listener);
    },
    setPointerOverEmpty: (isEmpty) => ipcRenderer.send('overlay:setPointerOverEmpty', isEmpty),
    setWidgetSize: (size) => ipcRenderer.invoke('overlay:setWidgetSize', size),
    setPlacement: (placement) => ipcRenderer.invoke('overlay:setPlacement', placement),
    setOpenKey: (binding) => ipcRenderer.invoke('overlay:setOpenKey', binding),
    onOpenKey: (cb) => {
      const handler = (): void => cb();
      ipcRenderer.on('overlay:openKey', handler);
      return () => {
        ipcRenderer.removeListener('overlay:openKey', handler);
      };
    },
    setShortcut: (action, binding) => ipcRenderer.invoke('overlay:setShortcut', action, binding),
    suspendHotkeys: (isSuspended) => ipcRenderer.invoke('overlay:suspendHotkeys', isSuspended),
    onShortcut: (cb) => {
      const handler = (_event: Electron.IpcRendererEvent, action: ShortcutAction): void =>
        cb(action);
      ipcRenderer.on('overlay:shortcut', handler);
      return () => {
        ipcRenderer.removeListener('overlay:shortcut', handler);
      };
    },
    setPushToTalk: (combo) => ipcRenderer.invoke('overlay:setPushToTalk', combo),
    onPushToTalk: (cb) => {
      const handler = (_event: Electron.IpcRendererEvent, isHeld: boolean): void => cb(isHeld);
      ipcRenderer.on('overlay:pushToTalk', handler);
      return () => {
        ipcRenderer.removeListener('overlay:pushToTalk', handler);
      };
    },
    onPushToMute: (cb) => {
      const handler = (_event: Electron.IpcRendererEvent, isHeld: boolean): void => cb(isHeld);
      ipcRenderer.on('overlay:pushToMute', handler);
      return () => {
        ipcRenderer.removeListener('overlay:pushToMute', handler);
      };
    },
    setIntroSeen: () => ipcRenderer.invoke('overlay:setIntroSeen'),
  },
  files: {
    list: () => ipcRenderer.invoke('files:list'),
    share: (file, groupId) =>
      ipcRenderer.invoke('files:share', webUtils.getPathForFile(file), groupId),
    grant: (id, userId, grant) => ipcRenderer.invoke('files:grant', id, userId, grant),
    unshare: (id) => ipcRenderer.invoke('files:unshare', id),
    read: (id, index) => ipcRenderer.invoke('files:read', id, index),
    start: (request) => ipcRenderer.invoke('files:start', request),
    write: (key, index, bytes, hash) => ipcRenderer.invoke('files:write', key, index, bytes, hash),
    pause: (key) => ipcRenderer.invoke('files:pause', key),
    rest: (key) => ipcRenderer.invoke('files:rest', key),
    cancel: (key) => ipcRenderer.invoke('files:cancel', key),
    show: (key) => ipcRenderer.invoke('files:show', key),
  },
  edit: {
    run: (command) => ipcRenderer.invoke('edit:run', command),
    copyImage: (png) => ipcRenderer.invoke('edit:copyImage', png),
    saveImage: (name, bytes) => ipcRenderer.invoke('edit:saveImage', name, bytes),
  },
  panel: {
    dragStart: (id) => ipcRenderer.send('panel:dragStart', id),
    dragMove: () => ipcRenderer.send('panel:dragMove'),
    dragEnd: () => ipcRenderer.send('panel:dragEnd'),
    resetPlace: (id) => ipcRenderer.invoke('panel:resetPlace', id),
    onDock: (callback) => {
      const listener = (_: Electron.IpcRendererEvent, id: PanelId): void => callback(id);
      ipcRenderer.on('panel:dock', listener);
      return () => ipcRenderer.removeListener('panel:dock', listener);
    },
    onMenu: (callback) => {
      const listener = (
        _: Electron.IpcRendererEvent,
        id: PanelId,
        point: { x: number; y: number },
      ): void => callback(id, point);
      ipcRenderer.on('panel:menu', listener);
      return () => ipcRenderer.removeListener('panel:menu', listener);
    },
  },
  music: {
    loadTrack: (videoId: string, startSeconds?: number): Promise<boolean> => {
      return ipcRenderer.invoke('music:loadTrack', { videoId, startSeconds });
    },
    openPlaylist: (listId) => ipcRenderer.invoke('music:openPlaylist', listId),
    pause: (): Promise<boolean> => {
      return ipcRenderer.invoke('music:pause');
    },
    resume: (): Promise<boolean> => {
      return ipcRenderer.invoke('music:resume');
    },
    seek: (seconds: number): Promise<boolean> => {
      return ipcRenderer.invoke('music:seek', { seconds });
    },
    setVolume: (volume: number, isMuted: boolean): Promise<boolean> => {
      return ipcRenderer.invoke('music:setVolume', { volume, isMuted });
    },
    stop: (): Promise<boolean> => {
      return ipcRenderer.invoke('music:stop');
    },
    onEnded: (cb: () => void): (() => void) => {
      const handler = (): void => {
        cb();
      };
      ipcRenderer.on('music:onEnded', handler);
      return () => {
        ipcRenderer.removeListener('music:onEnded', handler);
      };
    },
    loginGoogle: (): Promise<boolean> => {
      return ipcRenderer.invoke('music:loginGoogle');
    },
    checkAuth: (): Promise<{ isLoggedIn: boolean }> => {
      return ipcRenderer.invoke('music:checkAuth');
    },
    logoutGoogle: (): Promise<boolean> => {
      return ipcRenderer.invoke('music:logoutGoogle');
    },
    onAuthChange: (cb: (auth: { isLoggedIn: boolean }) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, auth: { isLoggedIn: boolean }): void => {
        cb(auth);
      };
      ipcRenderer.on('music:onAuthChange', handler);
      return () => {
        ipcRenderer.removeListener('music:onAuthChange', handler);
      };
    },
    onAdState: (cb: (data: { isAd: boolean }) => void): (() => void) => {
      const handler = (_event: Electron.IpcRendererEvent, data: { isAd: boolean }): void => {
        cb(data);
      };
      ipcRenderer.on('music:onAdState', handler);
      return () => {
        ipcRenderer.removeListener('music:onAdState', handler);
      };
    },
    handleBotSignal: (
      fromUserId: string,
      signal: unknown,
      iceServers?: unknown[],
    ): Promise<boolean> => {
      return ipcRenderer.invoke('music:handleBotSignal', { fromUserId, signal, iceServers });
    },
    removeBotPeer: (userId: string): Promise<boolean> => {
      return ipcRenderer.invoke('music:removeBotPeer', { userId });
    },
    onBotSignal: (cb: (data: { toUserId: string; signal: unknown }) => void): (() => void) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        data: { toUserId: string; signal: unknown },
      ): void => {
        cb(data);
      };
      ipcRenderer.on('music:onBotSignal', handler);
      return () => {
        ipcRenderer.removeListener('music:onBotSignal', handler);
      };
    },
  },
};

try {
  contextBridge.exposeInMainWorld('echoApi', echoApi);
} catch (error) {
  console.error('[Echo Preload] Failed to expose echoApi via contextBridge:', error);
  // Fallback for non-isolated context
  const globalScope = globalThis as Record<string, unknown>;
  globalScope['echoApi'] = echoApi;
}

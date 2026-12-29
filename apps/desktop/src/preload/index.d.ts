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
  getLoginItemSettings: () => Promise<{
    openAtLogin: boolean;
  }>;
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
  saveRecordedVideo: (options: { defaultName?: string; buffer: Uint8Array }) => Promise<{
    canceled: boolean;
    filePath: string | null;
    error?: string;
  }>;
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
    write: (key: string, index: number, bytes: Uint8Array, hash: string) => Promise<Download | null>;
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

declare global {
  interface Window {
    echoApi: EchoApi;
  }
}

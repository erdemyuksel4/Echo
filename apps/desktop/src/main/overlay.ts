import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  app,
  globalShortcut,
  powerMonitor,
  screen,
  type BrowserWindow,
  type Display,
} from 'electron';
import {
  computeWidgetBounds,
  createPressFilter,
  isComboInUse,
  isKeyCombo,
  isReservedCombo,
  KeyBindingSchema,
  KeyTracker,
  OverlayPlacementSchema,
  OverlayWidgetSizeSchema,
  parseOverlaySettings,
  reservableHotkey,
  SHORTCUT_ACTIONS,
  ShortcutActionSchema,
  type HotkeyResult,
  type AppWindowPlace,
  type KeyBinding,
  type OverlayMode,
  type OverlaySettings,
  type OverlayState,
  type OverlayWidgetSize,
  type PanelId,
  type Rect,
  type ShortcutAction,
} from '@echo/shared';
import { appIpc } from './appIpc';
import { trackAppWindow } from './appWindow';
import { KeyHelper } from './keyHelper';

// Above the taskbar, so the widget and panels are not covered by it.
const TOP_LEVEL = 'screen-saver';
const POINTER_INTERVAL_MS = 30;
const POINTER_REPEAT_TICKS = 10;
const RENDER_TIMEOUT_MS = 250;
const PARKED_DISTANCE = 100;
/** Windows itself moves windows shortly after a screen was added, removed or resized. */
const SCREEN_SETTLE_MS = 1000;

/** A game that is always on top itself passes Echo when it gets the focus, sometimes a bit later. */
const RAISE_DELAYS_MS = [30, 200, 800];
const RAISE_INTERVAL_MS = 2000;

/** What a watched key can do: an action, talking while held, or opening Echo. */
type KeyId = ShortcutAction | 'talk' | 'open';

/**
 * Switches Echo's single window between a small click-through widget and the full set of
 * panels. It is an ordinary top-level window: nothing is injected into other processes,
 * no keyboard hook is installed, and it is not hidden from capture or process lists.
 * Shortcuts come from the key helper; only the key that opens Echo is reserved with Windows,
 * unless the person chose one that Windows cannot reserve.
 */
export class OverlayController {
  private readonly settingsPath = join(app.getPath('userData'), 'overlay.json');
  private settings: OverlaySettings = this.loadSettings();
  private window: BrowserWindow | null = null;
  private mode: OverlayMode = 'passive';
  private widgetSize: OverlayWidgetSize = { width: 0, height: 0 };
  private hotkeyRegistered = false;
  private unavailableShortcuts: ShortcutAction[] = [];
  private areHotkeysSuspended = false;
  /** Windows keeps the key that opens Echo, and lets it take the keyboard. */
  private isOpenKeyReserved = false;
  /** Set while the microphone only transmits as long as this combination is held. */
  private talkCombo: string | null = null;
  private readonly tracker = new KeyTracker<KeyId>();
  private readonly keys = new KeyHelper({
    onKey: (code, isDown) => {
      if (isDown) this.startActions(this.tracker.press(code));
      else this.endActions(this.tracker.release(code));
    },
    onReservedKey: () => this.startActions(['open']),
    onReservedChange: (isReserved) => {
      this.isOpenKeyReserved = isReserved;
      if (!this.areHotkeysSuspended) this.watchKeys();
    },
    onInterrupted: () => this.endActions(this.tracker.reset()),
    onUnavailable: () => {
      if (!this.areHotkeysSuspended) this.registerHotkeys();
      this.sendState();
    },
  });
  private pointerTimer: NodeJS.Timeout | undefined;
  private raiseTimers: NodeJS.Timeout[] = [];
  private transition = 0;
  private resolveRendered: (() => void) | null = null;

  constructor() {
    this.registerHotkeys();
    app.on('will-quit', () => globalShortcut.unregisterAll());
    // Keys released on the lock screen are never reported.
    powerMonitor.on('lock-screen', () => {
      this.endActions(this.tracker.reset());
      this.keys.pause();
      if (!this.areHotkeysSuspended) this.watchKeys();
    });

    let settled: NodeJS.Timeout | undefined;
    const reposition = (): void => {
      this.applyBounds();
      clearTimeout(settled);
      settled = setTimeout(() => this.applyBounds(), SCREEN_SETTLE_MS);
    };
    screen.on('display-added', reposition);
    screen.on('display-removed', reposition);
    screen.on('display-metrics-changed', reposition);

    this.registerIpc();
  }

  attach(window: BrowserWindow): void {
    this.window = window;
    if (this.isAppWindow) {
      trackAppWindow(window, {
        onFocusChange: (isFocused) => {
          this.mode = isFocused ? 'open' : 'passive';
          this.sendState();
        },
        save: (appWindowPlace) => this.saveQuietly({ appWindowPlace }),
      });
      return;
    }
    window.setAlwaysOnTop(true, TOP_LEVEL);
    window.setOpacity(0);
    // Windows may pick the passive widget when another window closes; pass the focus on.
    // setFocusable would prevent that, but switching it back activates an unrelated window.
    window.on('focus', () => {
      if (this.mode === 'passive') window.blur();
    });
    window.on('blur', () => this.stayInFront());
    const raise = setInterval(() => this.raise(), RAISE_INTERVAL_MS);
    window.on('closed', () => {
      clearInterval(raise);
      this.raiseTimers.forEach(clearTimeout);
      if (this.window === window) this.window = null;
    });
  }

  /** Puts Echo in front of other windows that are always on top. The focus stays where it is. */
  private raise(): void {
    const window = this.window;
    if (!window || window.isDestroyed() || window.isFocused() || !window.isVisible()) return;
    window.moveTop();
  }

  private stayInFront(): void {
    this.raiseTimers.forEach(clearTimeout);
    this.raiseTimers = RAISE_DELAYS_MS.map((delay) => setTimeout(() => this.raise(), delay));
  }

  /** Decided when Echo starts; a change only counts after the restart. */
  readonly isAppWindow = this.settings.isAppWindow;

  get appWindowPlace(): AppWindowPlace | null {
    return this.settings.appWindowPlace;
  }

  saveAppWindow(isOn: boolean): void {
    this.saveQuietly({ isAppWindow: isOn });
  }

  get showInTaskbar(): boolean {
    return this.settings.showInTaskbar;
  }

  saveShowInTaskbar(isOn: boolean): void {
    this.updateSettings({ showInTaskbar: isOn });
  }

  get hotkey(): string {
    return this.settings.hotkey;
  }

  panelBounds(id: PanelId): Rect | null {
    return this.settings.panelWindows[id];
  }

  savePanelBounds(id: PanelId, bounds: Rect): void {
    this.updateSettings({ panelWindows: { ...this.settings.panelWindows, [id]: bounds } });
  }

  toggle(): Promise<void> {
    return this.mode === 'open' ? this.close() : this.open();
  }

  /**
   * For the icon beside the clock. Clicking it takes the focus from an ordinary window, so what
   * counts there is whether the window is on the screen.
   */
  toggleFromTray(): Promise<void> {
    if (!this.isAppWindow) return this.toggle();
    const isShown = this.window?.isVisible() === true && !this.window.isMinimized();
    return isShown ? this.close() : this.open();
  }

  async open(): Promise<void> {
    const window = this.window;
    if (!window) return;
    if (this.isAppWindow) {
      if (this.needsRestore && window.isVisible() && !window.isFocused()) window.minimize();
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
      return;
    }
    if (this.mode === 'open') {
      window.show();
      window.focus();
      return;
    }

    if (!(await this.switchMode('open', this.displayUnderCursor()))) return;
    window.setIgnoreMouseEvents(false);
    if (this.needsRestore) {
      window.minimize();
      window.restore();
    }
    window.show();
    window.focus();
    window.setOpacity(1);
  }

  /** Shows the passive state without opening the panels, for a silent start. */
  showPassive(): void {
    if (this.isAppWindow || this.mode !== 'passive') return;
    this.applyBounds();
    this.window?.showInactive();
    this.window?.setOpacity(1);
  }

  async close(): Promise<void> {
    const window = this.window;
    if (this.isAppWindow) {
      window?.minimize();
      return;
    }
    if (!window || this.mode === 'passive') return;
    if (!(await this.switchMode('passive', this.widgetDisplay()))) return;
    window.setIgnoreMouseEvents(true);
    this.showPassive();
  }

  /**
   * Windows fades in every window that goes from hidden to shown, so the window stays shown
   * in both modes and is only made transparent while its size and content change. Hiding it
   * would also keep the keyboard focus; blur hands it back to the game.
   */
  private async switchMode(mode: OverlayMode, display: Display): Promise<boolean> {
    const window = this.window;
    if (!window) return false;
    const id = ++this.transition;
    this.mode = mode;
    clearInterval(this.pointerTimer);
    window.setOpacity(0);
    if (mode === 'passive') window.blur();
    // A second key press during a wait has already started its own transition.
    const isCurrent = (): boolean => id === this.transition && !window.isDestroyed();
    // Until the page is drawn in its new size, Windows stretches the old picture over the whole
    // window, which looks like a flash. So the widget goes first.
    if (mode === 'open' && this.hasWidget) {
      await this.waitForPage(() => this.send('overlay:clear', null));
      if (!isCurrent()) return false;
    }
    window.setBounds(mode === 'open' ? display.bounds : this.passiveBounds());
    await this.waitForPage(() => this.sendState());
    return isCurrent();
  }

  /** Until the page has drawn what it was told, or does not answer. */
  private waitForPage(tell: () => void): Promise<void> {
    return new Promise((resolve) => {
      this.resolveRendered = resolve;
      setTimeout(resolve, RENDER_TIMEOUT_MS);
      tell();
    });
  }

  private get hasWidget(): boolean {
    return this.widgetSize.width > 0 && this.widgetSize.height > 0;
  }

  private passiveBounds(): Rect {
    const area = this.widgetDisplay().bounds;
    if (this.hasWidget) {
      return computeWidgetBounds(this.settings.placement, this.widgetSize, area);
    }
    // Nothing to show: wait beside the screens, where no game is covered.
    const left = Math.min(...screen.getAllDisplays().map((d) => d.bounds.x));
    return { x: left - PARKED_DISTANCE, y: area.y, width: 1, height: 1 };
  }

  private applyBounds(): void {
    const window = this.window;
    if (!window || this.isAppWindow) return;
    if (this.mode === 'open') {
      window.setBounds(screen.getDisplayMatching(window.getBounds()).bounds);
      return;
    }
    window.setBounds(this.passiveBounds());
  }

  private displayUnderCursor(): Display {
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  }

  private widgetDisplay(): Display {
    return (
      screen.getAllDisplays().find((d) => d.id === this.settings.displayId) ??
      screen.getPrimaryDisplay()
    );
  }

  /** Takes the assigned keys from Windows again, e.g. after one changed. */
  private registerHotkeys(): void {
    globalShortcut.unregisterAll();
    this.hotkeyRegistered =
      this.activeOpenKey !== null || this.register(this.settings.hotkey, () => void this.toggle());
    this.watchKeys();
    // Without the helper, Windows can still give Echo some combinations for itself.
    this.unavailableShortcuts = SHORTCUT_ACTIONS.filter((action) => {
      const binding = this.settings.shortcuts[action];
      if (!binding || this.keys.isAvailable) return false;
      // Windows reports only the press of a reserved key, so nothing would end the silence.
      if (action === 'pushToMute') return true;
      const accelerator = reservableHotkey(binding.combo);
      return !accelerator || !this.register(accelerator, () => this.startActions([action]));
    });
  }

  /** Null when Windows reserves the key that opens Echo, also because the helper cannot run. */
  private get activeOpenKey(): KeyBinding | null {
    return this.keys.isAvailable ? this.settings.openKey : null;
  }

  /**
   * Windows only lets a program take the keyboard for a key it reserved. After any other key it
   * would stay with the game, unless the window is minimized and restored, which can flash.
   */
  private get needsRestore(): boolean {
    return this.activeOpenKey !== null && !this.isOpenKeyReserved;
  }

  private watchKeys(): void {
    const bindings = SHORTCUT_ACTIONS.flatMap((action) => {
      const binding = this.settings.shortcuts[action];
      return binding ? [{ id: action, combo: binding.combo }] : [];
    });
    const talk = this.talkCombo ? [{ id: 'talk' as const, combo: this.talkCombo }] : [];
    const openKey = this.activeOpenKey;
    this.keys.reserve(openKey?.combo ?? null);
    const open =
      openKey && !this.isOpenKeyReserved ? [{ id: 'open' as const, combo: openKey.combo }] : [];
    this.keys.watch(this.tracker.setBindings([...bindings, ...talk, ...open]));
  }

  private startActions(ids: KeyId[]): void {
    for (const id of ids) {
      // The page knows whether somebody is typing, where the key must only write.
      if (id === 'open') this.send('overlay:openKey', null);
      else if (id === 'talk') this.send('overlay:pushToTalk', true);
      else if (id === 'pushToMute') this.send('overlay:pushToMute', true);
      else this.send('overlay:shortcut', id);
    }
  }

  private endActions(ids: KeyId[]): void {
    if (ids.includes('talk')) this.send('overlay:pushToTalk', false);
    if (ids.includes('pushToMute')) this.send('overlay:pushToMute', false);
  }

  private register(hotkey: string, onPress: () => void): boolean {
    try {
      const isNewPress = createPressFilter();
      return globalShortcut.register(hotkey, () => {
        if (isNewPress(performance.now())) onPress();
      });
    } catch (error) {
      console.warn('[Echo Overlay] Hotkey could not be registered:', hotkey, error);
      return false;
    }
  }

  private send(channel: string, value: unknown): void {
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send(channel, value);
  }

  /** Keeps the previous key when the new one cannot be used. */
  private assign(
    patch: Pick<Partial<OverlaySettings>, 'hotkey' | 'openKey' | 'shortcuts'>,
    isWorking: () => boolean,
  ): HotkeyResult {
    const previous = this.settings;
    this.settings = { ...previous, ...patch };
    this.registerHotkeys();
    if (isWorking()) {
      this.updateSettings(patch);
      return 'ok';
    }
    this.settings = previous;
    this.registerHotkeys();
    this.sendState();
    return 'taken';
  }

  private assignOpenKey(input: unknown): HotkeyResult {
    const binding = KeyBindingSchema.safeParse(input);
    if (!binding.success || isReservedCombo(binding.data.combo)) return 'invalid';
    const { combo } = binding.data;
    if (isComboInUse(combo, this.settings, 'open')) return 'duplicate';
    // Preferred where possible: the key does not reach the game as well.
    const hotkey = reservableHotkey(combo);
    if (!hotkey && !this.keys.isAvailable) return 'unsupported';
    const patch = hotkey ? { hotkey, openKey: null } : { openKey: binding.data };
    return this.assign(patch, () => this.hotkeyRegistered);
  }

  private assignShortcut(action: ShortcutAction, input: unknown): HotkeyResult {
    const binding = KeyBindingSchema.safeParse(input);
    if (!binding.success) return 'invalid';
    const { combo } = binding.data;
    if (isComboInUse(combo, this.settings, action)) return 'duplicate';
    if (!this.keys.isAvailable && !reservableHotkey(combo)) return 'unsupported';
    const shortcuts = { ...this.settings.shortcuts, [action]: binding.data };
    return this.assign({ shortcuts }, () => !this.unavailableShortcuts.includes(action));
  }

  private state(): OverlayState {
    return {
      mode: this.mode,
      hotkey: this.activeOpenKey?.label ?? this.settings.hotkey,
      openKey: this.activeOpenKey,
      hotkeyRegistered: this.hotkeyRegistered,
      shortcuts: this.settings.shortcuts,
      unavailableShortcuts: this.unavailableShortcuts,
      hasKeyHelper: this.keys.isAvailable,
      placement: this.settings.placement,
      introSeen: this.settings.introSeen,
      clickThrough: this.settings.clickThrough && !this.isAppWindow,
      showInTaskbar: this.settings.showInTaskbar,
      isAppWindow: this.isAppWindow,
    };
  }

  private sendState(): void {
    this.send('overlay:state', this.state());
  }

  /**
   * Lets clicks reach the window behind while the pointer is over an empty place. The page gets
   * no mouse events meanwhile, so it is told where the pointer is and says when it reaches a
   * panel. Electron could forward the mouse moves itself, but does so with a system-wide mouse
   * hook, which games' anti-cheat programs may object to.
   */
  private setLetsClicksThrough(isOn: boolean): void {
    clearInterval(this.pointerTimer);
    if (this.isAppWindow) return;
    const lets = isOn && this.settings.clickThrough;
    this.window?.setIgnoreMouseEvents(lets);
    if (!lets) return;

    let last = '';
    let ticks = 0;
    this.pointerTimer = setInterval(() => {
      const window = this.window;
      if (!window || window.isDestroyed()) return clearInterval(this.pointerTimer);
      const cursor = screen.getCursorScreenPoint();
      const { x, y } = window.getContentBounds();
      const point = { x: cursor.x - x, y: cursor.y - y };
      const key = `${point.x},${point.y}`;
      // Repeated now and then: a menu or dialog may open under a pointer that rests.
      if (key === last && ++ticks % POINTER_REPEAT_TICKS !== 0) return;
      last = key;
      window.webContents.send('overlay:pointer', point);
    }, POINTER_INTERVAL_MS);
  }

  private registerIpc(): void {
    appIpc.handle('overlay:getState', () => this.state());
    appIpc.handle('overlay:open', () => this.open());
    appIpc.handle('overlay:close', () => this.close());

    appIpc.handle('overlay:setClickThrough', (_, isOn: unknown) => {
      if (typeof isOn !== 'boolean') return;
      this.updateSettings({ clickThrough: isOn });
      if (this.mode === 'open') this.setLetsClicksThrough(false);
    });

    appIpc.on('overlay:setPointerOverEmpty', (_, isEmpty: unknown) => {
      if (this.mode === 'open') this.setLetsClicksThrough(isEmpty === true);
    });
    appIpc.handle('overlay:rendered', () => {
      this.resolveRendered?.();
      this.resolveRendered = null;
    });

    appIpc.handle('overlay:setWidgetSize', (_, input: unknown) => {
      const parsed = OverlayWidgetSizeSchema.safeParse(input);
      if (!parsed.success) return;
      this.widgetSize = parsed.data;
      if (this.mode !== 'passive') return;
      this.applyBounds();
    });

    appIpc.handle('overlay:setPlacement', (_, input: unknown) => {
      const parsed = OverlayPlacementSchema.safeParse(input);
      if (!parsed.success || !this.window) return;
      // The widget is dragged on the open overlay, so it belongs to that screen.
      const display = screen.getDisplayMatching(this.window.getBounds());
      this.updateSettings({ placement: parsed.data, displayId: display.id });
    });

    appIpc.handle('overlay:setIntroSeen', () => this.updateSettings({ introSeen: true }));

    appIpc.handle('overlay:setOpenKey', (_, input: unknown) => this.assignOpenKey(input));

    appIpc.handle('overlay:setShortcut', (_, target: unknown, input: unknown): HotkeyResult => {
      const action = ShortcutActionSchema.safeParse(target);
      if (!action.success) return 'invalid';
      if (input !== null) return this.assignShortcut(action.data, input);
      this.updateSettings({ shortcuts: { ...this.settings.shortcuts, [action.data]: null } });
      this.registerHotkeys();
      return 'ok';
    });

    // While a new key is being chosen, the old ones must reach the page instead of acting.
    appIpc.handle('overlay:suspendHotkeys', (_, isSuspended: unknown) => {
      this.areHotkeysSuspended = isSuspended === true;
      if (this.areHotkeysSuspended) {
        globalShortcut.unregisterAll();
        this.endActions(this.tracker.reset());
        this.keys.pause();
        return;
      }
      this.registerHotkeys();
      this.sendState();
    });

    appIpc.handle('overlay:setPushToTalk', (_, combo: unknown) => {
      this.talkCombo = typeof combo === 'string' && isKeyCombo(combo) ? combo : null;
      if (!this.areHotkeysSuspended) this.watchKeys();
    });
  }

  private updateSettings(patch: Partial<OverlaySettings>): void {
    this.saveQuietly(patch);
    this.sendState();
  }

  /** For what the page does not show. */
  private saveQuietly(patch: Partial<OverlaySettings>): void {
    this.settings = { ...this.settings, ...patch };
    try {
      writeFileSync(this.settingsPath, JSON.stringify(this.settings, null, 2));
    } catch (error) {
      console.error('[Echo Overlay] Settings could not be saved:', error);
    }
  }

  private loadSettings(): OverlaySettings {
    let raw: unknown = {};
    try {
      if (existsSync(this.settingsPath)) raw = JSON.parse(readFileSync(this.settingsPath, 'utf8'));
    } catch (error) {
      console.warn('[Echo Overlay] Settings file is unreadable, using defaults:', error);
    }
    return parseOverlaySettings(raw);
  }
}

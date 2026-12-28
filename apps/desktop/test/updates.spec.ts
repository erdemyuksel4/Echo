import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, state, stored } = vi.hoisted(() => {
  const stored = new Map<string, string>();
  const state = { downloaded: (_: { version: string }): void => undefined, busy: false };
  const api = {
    checkForUpdates: vi.fn(),
    installUpdateQuietly: vi.fn(),
    onUpdateDownloaded: (cb: typeof state.downloaded) => {
      state.downloaded = cb;
      return () => undefined;
    },
  };
  vi.stubGlobal('window', { screen: { width: 1920 }, echoApi: api });
  vi.stubGlobal('document', { querySelectorAll: () => [] });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  return { api, state, stored };
});
vi.mock('../src/renderer/src/services/p2pFileTransfer', () => ({
  p2pFileTransferService: { isInUse: () => state.busy },
}));
vi.mock('../src/renderer/src/stores/useScreenShareStore', () => ({
  useScreenShareStore: { getState: () => ({ viewingShare: null }) },
}));

import {
  checkAfterReconnect,
  handleAnnouncedRelease,
  isIdle,
  startAutoInstall,
} from '../src/renderer/src/services/updates';
import { notesSince } from '../src/renderer/src/services/whatsNew';
import { useChatWindowStore } from '../src/renderer/src/stores/useChatWindowStore';
import { useOverlayStore } from '../src/renderer/src/stores/useOverlayStore';
import { useVoiceStore } from '../src/renderer/src/stores/useVoiceStore';

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  stored.clear();
  state.busy = false;
  useOverlayStore.setState({ mode: 'passive' });
  useVoiceStore.setState({ currentChannelId: null });
  useChatWindowStore.setState({ drafts: {} });
});
afterEach(() => void vi.useRealTimers());

describe('installing by itself', () => {
  it('never interrupts voice, open panels, a half-written message or a shared file', () => {
    expect(isIdle()).toBe(true);
    useVoiceStore.setState({ currentChannelId: 'c' });
    expect(isIdle()).toBe(false);
    useVoiceStore.setState({ currentChannelId: null });
    useOverlayStore.setState({ mode: 'open' });
    expect(isIdle()).toBe(false);
    useOverlayStore.setState({ mode: 'passive' });
    useChatWindowStore.setState({ drafts: { c: 'yarım' } });
    expect(isIdle()).toBe(false);
    useChatWindowStore.setState({ drafts: {} });
    state.busy = true;
    expect(isIdle()).toBe(false);
  });

  it('waits for a full idle minute and tries a version only once', () => {
    startAutoInstall();
    useVoiceStore.setState({ currentChannelId: 'c' });
    state.downloaded({ version: '1.0.0' });
    vi.advanceTimersByTime(600_000);
    expect(api.installUpdateQuietly).not.toHaveBeenCalled();

    useVoiceStore.setState({ currentChannelId: null });
    vi.advanceTimersByTime(50_000);
    expect(api.installUpdateQuietly).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(api.installUpdateQuietly).toHaveBeenCalledTimes(1);

    state.downloaded({ version: '1.0.0' });
    vi.advanceTimersByTime(600_000);
    expect(api.installUpdateQuietly).toHaveBeenCalledTimes(1);
  });
});

describe('checking for updates', () => {
  it('asks again until an announced release can be downloaded', async () => {
    api.checkForUpdates
      .mockResolvedValueOnce({ available: false, version: '1.0.0' })
      .mockResolvedValue({ available: true, version: '1.0.1' });
    await handleAnnouncedRelease('1.0.1');
    await vi.advanceTimersByTimeAsync(600_000);
    expect(api.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('checks after a reconnect, but not every time for a shaky connection', async () => {
    api.checkForUpdates.mockResolvedValue({ available: false, version: '1.0.0' });
    vi.advanceTimersByTime(3_600_000);
    for (let i = 0; i < 20; i++) {
      checkAfterReconnect();
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(api.checkForUpdates).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(300_000);
    expect(api.checkForUpdates).toHaveBeenCalledTimes(2);
  });
});

describe('what is new', () => {
  const all = ['next', '0.1.10', '0.1.9', '0.1.8'].map((version) => ({ version, notes: ['x'] }));
  const versions = (seen: string | null, current: string): string[] =>
    notesSince(seen, current, all).map((r) => r.version);

  it('lists every version since the last one shown', () => {
    expect(versions('0.1.8', '0.1.10')).toEqual(['0.1.10', '0.1.9']);
    expect(versions('0.1.10', '0.1.10')).toEqual([]);
    expect(versions('0.1.8', '0.1.9')).toEqual(['0.1.9']);
  });

  it('explains only the running version when nothing was recorded', () => {
    expect(versions(null, '0.1.10')).toEqual(['0.1.10']);
  });
});

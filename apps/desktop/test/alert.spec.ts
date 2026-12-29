import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { showNotification, play } = vi.hoisted(() => {
  const showNotification = vi.fn();
  vi.stubGlobal('window', { screen: { width: 1920 }, echoApi: { showNotification } });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  return { showNotification, play: vi.fn() };
});
vi.mock('../src/renderer/src/services/sound', () => ({ soundService: { play } }));

import { alertMessage } from '../src/renderer/src/services/alert';
import { setAlertSetting } from '../src/renderer/src/stores/useAlertSettingsStore';
import {
  clearMessagePopups,
  useMessagePopupStore,
} from '../src/renderer/src/stores/useMessagePopupStore';
import { setOwnPresence } from '../src/renderer/src/stores/usePresenceStore';
import { useOverlayStore } from '../src/renderer/src/stores/useOverlayStore';

const shown = (): string[] => useMessagePopupStore.getState().popups.map((p) => p.body);

describe('message alerts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    clearMessagePopups();
    setAlertSetting('desktop', true);
    setAlertSetting('popup', true);
    useOverlayStore.setState({ mode: 'passive', isAppWindow: false });
  });
  afterEach(() => void vi.useRealTimers());

  it('plays a sound and shows the message for a few seconds', () => {
    alertMessage('Ali', 'gel');
    expect(play).toHaveBeenCalledWith('alert');
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(shown()).toEqual(['gel']);
    vi.advanceTimersByTime(6000);
    expect(shown()).toEqual([]);
  });

  it('keeps only the newest messages', () => {
    for (const text of ['1', '2', '3', '4']) alertMessage('Ali', text);
    expect(shown()).toEqual(['2', '3', '4']);
  });

  it('respects both switches', () => {
    setAlertSetting('desktop', false);
    alertMessage('Ali', 'gel');
    expect(showNotification).not.toHaveBeenCalled();
    expect(shown()).toEqual(['gel']);

    clearMessagePopups();
    setAlertSetting('popup', false);
    alertMessage('Ali', 'gel');
    expect(shown()).toEqual([]);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('stays quiet while the person is busy', () => {
    setOwnPresence('busy');
    alertMessage('Ali', 'gel');
    setOwnPresence('online');
    expect(play).not.toHaveBeenCalled();
    expect(showNotification).not.toHaveBeenCalled();
    expect(shown()).toEqual([]);
  });

  it('shows nothing beside the widget while the panels are open', () => {
    useOverlayStore.setState({ mode: 'open' });
    alertMessage('Ali', 'gel');
    expect(shown()).toEqual([]);
  });

  it('leaves an ordinary window to the notifications of Windows', () => {
    useOverlayStore.setState({ isAppWindow: true });
    alertMessage('Ali', 'gel');
    expect(shown()).toEqual([]);
    expect(showNotification).toHaveBeenCalledTimes(1);
  });

  it('shortens long messages and names files', () => {
    alertMessage('Ali', 'a'.repeat(500));
    alertMessage('Ali', '');
    expect(shown()).toEqual(['a'.repeat(120), 'Dosya gönderdi']);
  });
});

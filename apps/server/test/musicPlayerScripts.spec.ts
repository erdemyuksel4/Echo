import { Script } from 'node:vm';
import { describe, it, expect } from 'vitest';
// The desktop app has no test runner of its own. This file has no Electron imports.
import {
  INSTALL_SCRIPT,
  handleSignalScript,
  loadVideoScript,
  removePeerScript,
  setStateScript,
} from '../../desktop/src/main/musicPlayerScripts';

describe('music player page scripts', () => {
  it.each([
    ['install', INSTALL_SCRIPT],
    ['state', setStateScript({ paused: false, volume: 50 }, 12)],
    ['load', loadVideoScript('dQw4w9WgXcQ', 3)],
    ['signal', handleSignalScript('user', { type: 'offer', sdp: 'v=0' }, undefined)],
    ['remove', removePeerScript('user')],
  ])('%s is plain JavaScript', (_name, code) => {
    expect(() => new Script(code)).not.toThrow();
  });

  it('keeps hostile values inside a string', () => {
    const calls: unknown[][] = [];
    const handleSignal = (...args: unknown[]): void => void calls.push(args);
    const hostile = `"); window.hacked = true; ("</script>\u2028`;
    const window: Record<string, unknown> = { __eqo: { handleSignal } };
    new Function('window', handleSignalScript(hostile, { type: hostile }, []))(window);
    expect(window.hacked).toBeUndefined();
    expect(calls).toEqual([[hostile, { type: hostile }, []]]);
  });
});

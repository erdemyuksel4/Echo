import { expect, it, vi } from 'vitest';

vi.mock('../src/renderer/src/services/signedFetch', () => ({
  getSignedAuthHeaders: () => Promise.resolve({}),
}));

import { iceServersService } from '../src/renderer/src/services/iceServers';

it('continues with the public servers when the relay answer never comes', async () => {
  vi.stubGlobal(
    'fetch',
    (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('timed out')));
      }),
  );
  expect((await iceServersService.fetchIceServers()).length).toBeGreaterThan(0);
}, 8_000);

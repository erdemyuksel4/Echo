import { describe, it, expect, vi } from 'vitest';
import { app } from '../src/index';

describe('Admin Update Announcement Endpoint', () => {
  it('returns 503 when RELEASE_NOTIFY_SECRET is not configured', async () => {
    const res = await app.request(
      '/api/admin/announce-update',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: '0.1.69' }),
      },
      {},
    );
    expect(res.status).toBe(503);
  });

  it('returns 401 when Authorization header is missing or wrong', async () => {
    const env = { RELEASE_NOTIFY_SECRET: 'super-secret-token' };

    const resMissing = await app.request(
      '/api/admin/announce-update',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: '0.1.69' }),
      },
      env,
    );
    expect(resMissing.status).toBe(401);

    const resWrong = await app.request(
      '/api/admin/announce-update',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer wrong-token',
        },
        body: JSON.stringify({ version: '0.1.69' }),
      },
      env,
    );
    expect(resWrong.status).toBe(401);
  });

  it('returns 400 for invalid payload', async () => {
    const env = { RELEASE_NOTIFY_SECRET: 'super-secret-token' };

    const res = await app.request(
      '/api/admin/announce-update',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer super-secret-token',
        },
        body: JSON.stringify({ version: '' }),
      },
      env,
    );
    expect(res.status).toBe(400);
  });

  it('notifies all active users via UserDO and returns delivery counts', async () => {
    const notifyFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ok: true, delivered: 2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const registryFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ userIds: ['user-a', 'user-b'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const mockEnv = {
      RELEASE_NOTIFY_SECRET: 'super-secret-token',
      USER_DO: {
        idFromName: (name: string) => name,
        get: (id: string) => ({
          fetch: id === 'global-device-link' ? registryFetch : notifyFetch,
        }),
      },
    };

    const res = await app.request(
      '/api/admin/announce-update',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer super-secret-token',
        },
        body: JSON.stringify({ version: '0.1.69', notes: 'Yeni sürüm' }),
      },
      mockEnv,
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      version: string;
      usersChecked: number;
      socketsNotified: number;
    };
    expect(body).toEqual({
      ok: true,
      version: '0.1.69',
      usersChecked: 2,
      socketsNotified: 4,
    });
    expect(notifyFetch).toHaveBeenCalledTimes(2);
  });
});

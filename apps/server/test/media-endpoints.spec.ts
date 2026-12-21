import { describe, it, expect, vi } from 'vitest';
import { app } from '../src/index';
import { generateKeyPair, deriveUserId, signMessage } from '@echo/shared';

function makeSignedHeaders(target: string): { headers: Record<string, string>; userId: string } {
  const kp = generateKeyPair();
  const userId = deriveUserId(kp.publicKeyHex);
  const ts = Date.now();
  const sig = signMessage(`echo-auth|${target}|${ts}`, kp.privateKeyHex);
  return {
    userId,
    headers: {
      'X-Echo-User-Id': userId,
      'X-Echo-Pubkey': kp.publicKeyHex,
      'X-Echo-Ts': String(ts),
      'X-Echo-Sig': sig,
    },
  };
}

describe('Faz 4 - Media Endpoints', () => {
  it('GET /api/giphy/search returns empty unconfigured response when GIPHY_API_KEY is not set', async () => {
    const res = await app.request('/api/giphy/search?q=cat', undefined, {});
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: unknown[]; configured?: boolean };
    expect(body.results).toEqual([]);
    expect(body.configured).toBe(false);
  });

  it('GET /api/giphy/search returns JSON with results array when GIPHY_API_KEY is set', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'gif123',
              title: 'Funny Cat',
              images: {
                original: { url: 'https://media.giphy.com/cat.gif', width: '400', height: '300' },
                fixed_width: {
                  url: 'https://media.giphy.com/cat-preview.gif',
                  width: '200',
                  height: '150',
                },
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const res = await app.request('/api/giphy/search?q=cat', undefined, {
      GIPHY_API_KEY: 'test-giphy-secret',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { results: Array<{ id: string; url: string }> };
    expect(Array.isArray(body.results)).toBe(true);
    expect(body.results.length).toBe(1);
    expect(body.results[0]?.id).toBe('gif123');
    expect(body.results[0]?.url).toBe('https://media.giphy.com/cat.gif');
  });

  it('POST /api/groups/:id/attachments rejects unauthenticated requests with 401', async () => {
    const res = await app.request('/api/groups/group123/attachments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invalid: true }),
    });
    expect(res.status).toBe(401);
  });

  it('POST /api/groups/:id/attachments fails with 400 for authenticated group member with invalid payload', async () => {
    const { headers } = makeSignedHeaders('attachment:group123');
    const mockEnv = {
      USER_DO: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async () =>
            new Response(JSON.stringify([{ group_id: 'group123', group_name: 'Test' }]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      },
    };

    const res = await app.request(
      '/api/groups/group123/attachments',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ invalid: true }),
      },
      mockEnv,
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('Geçersiz ek verisi');
  });
});

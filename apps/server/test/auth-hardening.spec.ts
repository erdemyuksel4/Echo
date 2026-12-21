import { describe, it, expect } from 'vitest';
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

describe('HTTP Auth Hardening', () => {
  it('GET /api/users/:userId/groups rejects unauthenticated (401) and cross-user (403) requests', async () => {
    const unauth = await app.request('/api/users/someone/groups');
    expect(unauth.status).toBe(401);

    const { headers } = makeSignedHeaders('user-groups');
    const crossUser = await app.request('/api/users/other-user-id/groups', { headers });
    expect(crossUser.status).toBe(403);
  });

  it('GET /api/users/:userId/dm-threads rejects unauthenticated (401) and cross-user (403) requests', async () => {
    const unauth = await app.request('/api/users/someone/dm-threads');
    expect(unauth.status).toBe(401);

    const { headers } = makeSignedHeaders('user-dm');
    const crossUser = await app.request('/api/users/other-user-id/dm-threads', { headers });
    expect(crossUser.status).toBe(403);
  });

  it('GET /api/groups/:id/invite rejects unauthenticated (401) and non-member (403) requests', async () => {
    const unauth = await app.request('/api/groups/grp-secret/invite');
    expect(unauth.status).toBe(401);

    const { headers } = makeSignedHeaders('invite:grp-secret');
    const mockEnv = {
      USER_DO: {
        idFromName: (name: string) => name,
        get: () => ({
          fetch: async () =>
            new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      },
    };

    const nonMember = await app.request('/api/groups/grp-secret/invite', { headers }, mockEnv);
    expect(nonMember.status).toBe(403);
  });

  it('GET /api/groups/:id/attachments/:attachmentId rejects unauthenticated requests with 401', async () => {
    const res = await app.request('/api/groups/grp1/attachments/att1');
    expect(res.status).toBe(401);
  });
});

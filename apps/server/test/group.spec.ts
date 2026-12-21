import { describe, it, expect } from 'vitest';
import { app } from '../src/index';
import { generateKeyPair, signMessage } from '@echo/shared';

describe('Server Group Routes', () => {
  it('POST /api/groups should reject invalid signature', async () => {
    const keypair = generateKeyPair();
    const ts = Date.now();
    const wrongSig = '0'.repeat(128);

    const res = await app.request('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Grubu',
        displayName: 'Erdem',
        pubkey: keypair.publicKeyHex,
        ts,
        sig: wrongSig,
      }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('İmza doğrulanamadı');
  });

  it('POST /api/groups should accept legacy ownerDisplayName & ownerPubkey and perform signature verification', async () => {
    const keypair = generateKeyPair();
    const ts = Date.now();
    const wrongSig = '0'.repeat(128);

    const res = await app.request('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Legacy Grubu',
        ownerDisplayName: 'Erdem Owner',
        ownerPubkey: keypair.publicKeyHex,
        ts,
        sig: wrongSig,
      }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('İmza doğrulanamadı');
  });

  it('POST /api/groups should reject expired timestamp', async () => {
    const keypair = generateKeyPair();
    const oldTs = Date.now() - 100_000; // 100 sec ago
    const payload = `echo-create-group|Test Grubu|${oldTs}`;
    const sig = signMessage(payload, keypair.privateKey);

    const res = await app.request('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Grubu',
        displayName: 'Erdem',
        pubkey: keypair.publicKeyHex,
        ts: oldTs,
        sig,
      }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('İstek zaman aşımına uğramış');
  });

  it('POST /api/groups/join should reject invalid invite code format', async () => {
    const keypair = generateKeyPair();
    const ts = Date.now();
    const payload = `echo-join-group|INVALID_CODE|${ts}`;
    const sig = signMessage(payload, keypair.privateKey);

    const res = await app.request('/api/groups/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inviteCode: 'INVALID_CODE',
        displayName: 'Arkadaş',
        pubkey: keypair.publicKeyHex,
        ts,
        sig,
      }),
    });

    expect(res.status).toBe(400);
  });

  it('DELETE /api/groups/:id should reject invalid signature', async () => {
    const keypair = generateKeyPair();
    const ts = Date.now();
    const wrongSig = '0'.repeat(128);

    const res = await app.request('/api/groups/grp123', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pubkey: keypair.publicKeyHex,
        ts,
        sig: wrongSig,
      }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('İmza doğrulanamadı');
  });

  it('POST /api/groups/:id/leave should reject expired timestamp', async () => {
    const keypair = generateKeyPair();
    const oldTs = Date.now() - 100_000;
    const payload = `echo-leave-group|grp123|${oldTs}`;
    const sig = signMessage(payload, keypair.privateKey);

    const res = await app.request('/api/groups/grp123/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pubkey: keypair.publicKeyHex,
        ts: oldTs,
        sig,
      }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe('İstek zaman aşımına uğramış');
  });

  it('POST /api/groups should reject when user already created 10 groups', async () => {
    const keypair = generateKeyPair();
    const ts = Date.now();
    const name = 'On Birinci Grup';
    const payload = `echo-create-group|${name}|${ts}`;
    const sig = signMessage(payload, keypair.privateKey);

    const mockEnv = {
      USER_DO: {
        idFromName: (id: string) => id,
        get: () => ({
          fetch: async () =>
            new Response(JSON.stringify({ count: 10 }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      },
    };

    const res = await app.request(
      '/api/groups',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          displayName: 'Erdem',
          pubkey: keypair.publicKeyHex,
          ts,
          sig,
        }),
      },
      mockEnv,
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain('En fazla 10 grup');
  });
});

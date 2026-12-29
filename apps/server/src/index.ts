import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { ulid } from 'ulidx';
import {
  APP_NAME,
  PROTOCOL_VERSION,
  HealthResponseSchema,
  CreateGroupRequestSchema,
  JoinGroupRequestSchema,
  DeleteGroupRequestSchema,
  LeaveGroupRequestSchema,
  AttachmentUploadRequestSchema,
  deriveUserId,
  verifySignature,
  DEFAULT_FALLBACK_ICE_SERVERS,
  TurnResponseSchema,
  DeviceLinkInitRequestSchema,
  DeviceLinkClaimRequestSchema,
  DeviceLinkApproveRequestSchema,
  DeviceLinkRejectRequestSchema,
  ServerAppUpdateAvailablePayloadSchema,
  type HealthResponse,
} from '@echo/shared';
import { version } from '../package.json';
import { GroupDO } from './durable/GroupDO';
import { UserDO } from './durable/UserDO';
import { clientAddress, readJson, searchLimiter } from './lib/requests';

export { GroupDO, UserDO };

export interface Env {
  ENVIRONMENT?: string;
  ALLOWED_CREATOR_IDS?: string;
  GIPHY_API_KEY?: string;
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
  RELEASE_NOTIFY_SECRET?: string;
  /** Apps older than this may read, but not write. Empty means that every version may. */
  MIN_APP_VERSION?: string;
  GROUP_DO: DurableObjectNamespace<GroupDO>;
  USER_DO: DurableObjectNamespace<UserDO>;
}

export const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ error: 'Sunucuda bir hata oluştu, tekrar dene' }, 500);
});

// Root landing page
app.get('/', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html lang="tr">
      <head>
        <title>Echo Server — Aktif</title>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          * { box-sizing: border-box; }
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 1rem; }
          .card { background: #1e293b; padding: 2.5rem 2rem; border-radius: 1.25rem; box-shadow: 0 20px 35px -10px rgba(0,0,0,0.6); text-align: center; max-width: 440px; width: 100%; border: 1px solid #334155; }
          .badge { display: inline-flex; align-items: center; gap: 0.5rem; background: rgba(16, 185, 129, 0.15); color: #34d399; font-weight: 600; font-size: 0.875rem; padding: 0.35rem 0.85rem; border-radius: 9999px; margin-bottom: 1.25rem; border: 1px solid rgba(16, 185, 129, 0.3); }
          .dot { width: 8px; height: 8px; border-radius: 50%; background: #10b981; }
          h1 { color: #818cf8; margin: 0 0 0.75rem 0; font-size: 1.75rem; }
          p { color: #94a3b8; line-height: 1.6; margin: 0 0 1rem 0; font-size: 0.95rem; }
          .meta { font-size: 0.8rem; color: #64748b; margin-top: 1.5rem; padding-top: 1rem; border-top: 1px solid #334155; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge"><span class="dot"></span> Sunucu Aktif ve Çalışıyor</div>
          <h1>Echo Server</h1>
          <p>Echo arka plan sunucusu Cloudflare Workers & Durable Objects üzerinde başarıyla devrede.</p>
          <div class="meta">Cloudflare Workers (Free) • Durum: OK</div>
        </div>
      </body>
    </html>
  `);
});

// ── Signed HTTP Request Authentication Helpers ───────────────────────────────

interface SignedHttpAuthResult {
  ok: true;
  userId: string;
  pubkey: string;
}

interface SignedHttpAuthError {
  ok: false;
  status: 400 | 401;
  error: string;
}

function verifySignedHttpRequest(
  req: {
    header: (name: string) => string | undefined;
    query: (name: string) => string | undefined;
  },
  expectedTarget: string,
): SignedHttpAuthResult | SignedHttpAuthError {
  const userId = req.header('X-Echo-User-Id') ?? req.query('userId') ?? '';
  const pubkey = req.header('X-Echo-Pubkey') ?? req.query('pubkey') ?? '';
  const tsStr = req.header('X-Echo-Ts') ?? req.query('ts') ?? '';
  const sig = req.header('X-Echo-Sig') ?? req.query('sig') ?? '';

  if (!userId || !pubkey || !tsStr || !sig) {
    return { ok: false, status: 401, error: 'İmzalı kimlik doğrulama başlıkları eksik' };
  }

  const ts = parseInt(tsStr, 10);
  if (Number.isNaN(ts) || Math.abs(Date.now() - ts) > 60_000) {
    return { ok: false, status: 401, error: 'İstek zaman aşımına uğradı' };
  }

  const derivedId = deriveUserId(pubkey);
  if (derivedId !== userId) {
    return { ok: false, status: 401, error: 'Kimlik uyuşmazlığı' };
  }

  const payload = `echo-auth|${expectedTarget}|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return { ok: false, status: 401, error: 'Geçersiz imza' };
  }

  return { ok: true, userId, pubkey };
}

/** A file of 10 MB grows by a third as text. */
const MAX_UPLOAD_BYTES = 14 * 1024 * 1024;

const groupStubOf = (env: Env, groupId: string) =>
  env.GROUP_DO.get(env.GROUP_DO.idFromName(groupId.toLowerCase()));
const userStubOf = (env: Env, userId: string) => env.USER_DO.get(env.USER_DO.idFromName(userId));

/** Without this entry the group does not appear in the person's list, so it is tried twice. */
async function addMembership(
  env: Env,
  userId: string,
  membership: { groupId: string; groupName: string; isOwner?: boolean },
): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await userStubOf(env, userId).fetch('http://do/internal/add-membership', {
        method: 'POST',
        body: JSON.stringify(membership),
      });
      if (res.ok) return true;
    } catch (err) {
      console.warn('Failed to register membership in UserDO:', err);
    }
  }
  return false;
}

async function removeMembership(env: Env, userId: string, groupId: string): Promise<void> {
  try {
    await userStubOf(env, userId).fetch('http://do/internal/remove-membership', {
      method: 'POST',
      body: JSON.stringify({ groupId }),
    });
  } catch (err) {
    console.warn('Failed to remove membership from UserDO:', err);
  }
}

/** Relay traffic can cost money, so only members of a group get it, and not without end. */
async function mayUseTurn(env: Env, userId: string): Promise<boolean> {
  try {
    const res = await userStubOf(env, userId).fetch('http://do/internal/turn-access', {
      method: 'POST',
    });
    return res.ok && ((await res.json()) as { allowed: boolean }).allowed;
  } catch (err) {
    console.warn('Failed to check TURN access:', err);
    return false;
  }
}

async function isUserMemberOfGroup(env: Env, userId: string, groupId: string): Promise<boolean> {
  try {
    const userStub = env.USER_DO.get(env.USER_DO.idFromName(userId));
    const res = await userStub.fetch('http://do/internal/memberships');
    if (!res.ok) return false;
    const memberships = (await res.json()) as { group_id: string }[];
    const normalized = groupId.toLowerCase();
    return memberships.some((m) => m.group_id.toLowerCase() === normalized);
  } catch {
    return false;
  }
}

// WebRTC ICE / TURN configuration (requires signed auth to protect TURN quota)
app.get('/api/turn', async (c) => {
  const auth = verifySignedHttpRequest(c.req, 'turn');
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }

  const turnKeyId = c.env?.CLOUDFLARE_TURN_KEY_ID;
  const turnApiToken = c.env?.CLOUDFLARE_TURN_API_TOKEN;

  // 1. If Cloudflare Calls TURN credentials are set in secrets, generate ephemeral credentials
  if (turnKeyId && turnApiToken && (await mayUseTurn(c.env, auth.userId))) {
    try {
      const cfRes = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${turnKeyId}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${turnApiToken}`,
            'Content-Type': 'application/json',
          },
          // An expired credential cuts a running call, so this covers the longest one.
          body: JSON.stringify({ ttl: 86400 }),
        },
      );

      if (cfRes.ok) {
        const raw = await cfRes.json();
        const parsed = TurnResponseSchema.safeParse(raw);
        if (parsed.success && parsed.data.iceServers.length > 0) {
          return c.json(parsed.data);
        }
      } else {
        console.error('Cloudflare Calls TURN credentials generation error:', cfRes.status);
      }
    } catch (err) {
      console.error('Error fetching Cloudflare Calls TURN credentials:', err);
    }
  }

  // 2. High-reliability fallback: Cloudflare STUN & Google STUN
  return c.json({
    iceServers: DEFAULT_FALLBACK_ICE_SERVERS,
  });
});

app.get('/api/health', (c) => {
  const healthData: HealthResponse = {
    status: 'ok',
    app: APP_NAME,
    version,
    protocolVersion: PROTOCOL_VERSION,
    timestamp: Date.now(),
  };

  const parsed = HealthResponseSchema.parse(healthData);
  return c.json(parsed);
});

// ── Device Link API (QR & Code Transfer) ───────────────────────────────────

function getDeviceLinkDO(env: Env) {
  const doId = env.USER_DO.idFromName('global-device-link');
  return env.USER_DO.get(doId);
}

// 1. Yeni Cihaz (Cihaz B): Oturum başlatır (6 haneli kod & oturum id alır)
app.post('/api/auth/link/init', async (c) => {
  const rawBody = await readJson(c);
  const parse = DeviceLinkInitRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz parametreler' }, 400);
  }

  const stub = getDeviceLinkDO(c.env);
  return stub.fetch(
    `http://do/internal/device-link/init?address=${encodeURIComponent(clientAddress(c))}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parse.data),
    },
  );
});

// 2. Giriş Yapılmış Cihaz (Cihaz A): 6 haneli kodu girer ve oturumu sorgulayıp talep eder
app.post('/api/auth/link/claim', async (c) => {
  const rawBody = await readJson(c);
  const parse = DeviceLinkClaimRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz kod veya parametre' }, 400);
  }

  const stub = getDeviceLinkDO(c.env);
  return stub.fetch(
    `http://do/internal/device-link/claim?address=${encodeURIComponent(clientAddress(c))}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parse.data),
    },
  );
});

// 3. Giriş Yapılmış Cihaz (Cihaz A): Onay verir ve şifreli kimliği yükler
app.post('/api/auth/link/approve', async (c) => {
  const rawBody = await readJson(c);
  const parse = DeviceLinkApproveRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz onay parametresi' }, 400);
  }

  const stub = getDeviceLinkDO(c.env);
  return stub.fetch('http://do/internal/device-link/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parse.data),
  });
});

// 4. Giriş Yapılmış Cihaz (Cihaz A): Talebi reddeder
app.post('/api/auth/link/reject', async (c) => {
  const rawBody = await readJson(c);
  const parse = DeviceLinkRejectRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz istek' }, 400);
  }

  const stub = getDeviceLinkDO(c.env);
  return stub.fetch('http://do/internal/device-link/reject', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(parse.data),
  });
});

// 5. Cihaz B: Oturum durumunu sorgular (Polling)
app.get('/api/auth/link/status/:sessionId', async (c) => {
  const sessionId = c.req.param('sessionId');
  const stub = getDeviceLinkDO(c.env);
  return stub.fetch(
    `http://do/internal/device-link/status?sessionId=${encodeURIComponent(sessionId)}`,
    {
      method: 'GET',
    },
  );
});

// Create Group
app.post('/api/groups', async (c) => {
  const rawBody = await readJson(c);
  const parse = CreateGroupRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz grup oluşturma parametreleri' }, 400);
  }

  const { name, displayName, pubkey, ts, sig } = parse.data;

  // 1. Timestamp check (±60s)
  const now = Date.now();
  if (Math.abs(now - ts) > 60_000) {
    return c.json({ error: 'İstek zaman aşımına uğramış' }, 400);
  }

  // 2. UserId and signature verification
  const userId = deriveUserId(pubkey);
  const payload = `echo-create-group|${name}|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return c.json({ error: 'İmza doğrulanamadı' }, 401);
  }

  // 3. Creator permission check
  const allowed = c.env.ALLOWED_CREATOR_IDS?.trim();
  if (allowed && allowed.length > 0) {
    const list = allowed.split(',').map((id) => id.trim());
    if (!list.includes(userId)) {
      return c.json({ error: 'Grup oluşturma yetkiniz bulunmuyor' }, 403);
    }
  }

  // 3b. Per-user group creation limit (max 10 groups per user)
  const MAX_GROUPS_PER_USER = 10;
  let createdCount: number;
  try {
    const countRes = await userStubOf(c.env, userId).fetch(
      'http://do/internal/created-groups/count',
    );
    if (!countRes.ok) throw new Error(`status ${countRes.status}`);
    createdCount = ((await countRes.json()) as { count: number }).count;
  } catch (err) {
    console.warn('Failed to check created groups limit in UserDO:', err);
    return c.json({ error: 'Şu an grup oluşturulamıyor, tekrar dene' }, 503);
  }
  if (createdCount >= MAX_GROUPS_PER_USER) {
    return c.json(
      {
        error: `En fazla ${MAX_GROUPS_PER_USER} grup oluşturabilirsiniz. Yeni grup açmak için mevcut gruplarınızdan birini silin.`,
      },
      403,
    );
  }

  // 4. Generate unique Group ID and initialize GroupDO
  const groupId = ulid().toLowerCase();
  const groupDoId = c.env.GROUP_DO.idFromName(groupId);
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const initRes = await groupStub.fetch('http://do/internal/init', {
    method: 'POST',
    body: JSON.stringify({
      groupId,
      name,
      ownerId: userId,
      ownerPubkey: pubkey,
      ownerDisplayName: displayName,
    }),
  });

  if (!initRes.ok) {
    const errData = (await initRes.json().catch(() => ({}))) as { error?: string };
    return c.json({ error: errData.error ?? 'Grup başlatılamadı' }, 500);
  }

  const initData = (await initRes.json()) as { defaultInviteCode: string };

  // 5. Add membership to owner's UserDO (marked as owner for group creation quota)
  if (!(await addMembership(c.env, userId, { groupId, groupName: name, isOwner: true }))) {
    await groupStub.fetch('http://do/internal/delete', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    return c.json({ error: 'Grup oluşturulamadı, tekrar dene' }, 503);
  }

  return c.json({
    groupId,
    name,
    ownerId: userId,
    inviteCode: initData.defaultInviteCode,
  });
});

// Join Group via Invite
app.post('/api/groups/join', async (c) => {
  const rawBody = await readJson(c);
  const parse = JoinGroupRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz davet katılım parametreleri' }, 400);
  }

  const { inviteCode, displayName, pubkey, ts, sig } = parse.data;

  // 1. Timestamp check
  const now = Date.now();
  if (Math.abs(now - ts) > 60_000) {
    return c.json({ error: 'İstek zaman aşımına uğramış' }, 400);
  }

  // 2. UserId and signature verification
  const userId = deriveUserId(pubkey);
  const payload = `echo-join-group|${inviteCode}|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return c.json({ error: 'İmza doğrulanamadı' }, 401);
  }

  // 3. Extract groupId from invite code format: ECHO-<groupIdPrefix>-<suffix>
  // or pass directly to GroupDO. The invite code starts with ECHO-<groupId>-
  const parts = inviteCode.split('-');
  if (parts.length < 3 || parts[0] !== 'ECHO') {
    return c.json({ error: 'Geçersiz davet kodu biçimi' }, 400);
  }

  const groupIdPrefix = parts[1];
  if (!groupIdPrefix) {
    return c.json({ error: 'Geçersiz davet kodu' }, 400);
  }

  // If prefix was partial or full, find GroupDO id
  const groupDoId = c.env.GROUP_DO.idFromName(groupIdPrefix.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const joinRes = await groupStub.fetch('http://do/internal/join', {
    method: 'POST',
    body: JSON.stringify({
      inviteCode,
      userId,
      displayName,
      pubkey,
    }),
  });

  if (!joinRes.ok) {
    const errData = (await joinRes.json()) as { error?: string };
    return c.json({ error: errData.error ?? 'Katılma başarısız' }, 400);
  }

  const joinData = (await joinRes.json()) as { snapshot: { group: { id: string; name: string } } };

  const { id: groupId, name: groupName } = joinData.snapshot.group;
  if (!(await addMembership(c.env, userId, { groupId, groupName }))) {
    return c.json({ error: 'Gruba katılma tamamlanamadı, kodu tekrar gir' }, 503);
  }

  return c.json(joinData);
});

// Delete group (Owner only)
app.delete('/api/groups/:id', async (c) => {
  const groupId = c.req.param('id');
  if (!groupId) {
    return c.json({ error: 'Grup ID zorunludur' }, 400);
  }

  const body = await readJson(c);
  const parseResult = DeleteGroupRequestSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ error: 'Geçersiz istek parametreleri' }, 400);
  }

  const { sig, pubkey, ts } = parseResult.data;

  // Check timestamp freshness (+/- 60 sec)
  if (Math.abs(Date.now() - ts) > 60_000) {
    return c.json({ error: 'İstek zaman aşımına uğramış' }, 400);
  }

  // Verify signature: echo-delete-group|<groupId>|<ts>
  const payload = `echo-delete-group|${groupId}|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return c.json({ error: 'İmza doğrulanamadı' }, 401);
  }

  const userId = deriveUserId(pubkey);
  const groupDoId = c.env.GROUP_DO.idFromName(groupId.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const delRes = await groupStub.fetch('http://do/internal/delete', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });

  if (!delRes.ok) {
    const errData = (await delRes.json()) as { error?: string };
    return c.json({ error: errData.error ?? 'Grup silinemedi' }, delRes.status as 400 | 403 | 404);
  }

  const delData = (await delRes.json()) as { success: boolean; memberUserIds?: string[] };

  // Remove membership from UserDO for all members
  if (delData.memberUserIds && Array.isArray(delData.memberUserIds)) {
    const { memberUserIds } = delData;
    await Promise.all(memberUserIds.map((id) => removeMembership(c.env, id, groupId)));
  }

  return c.json({ success: true, groupId });
});

// Leave group (Non-owner member)
app.post('/api/groups/:id/leave', async (c) => {
  const groupId = c.req.param('id');
  if (!groupId) {
    return c.json({ error: 'Grup ID zorunludur' }, 400);
  }

  const body = await readJson(c);
  const parseResult = LeaveGroupRequestSchema.safeParse(body);
  if (!parseResult.success) {
    return c.json({ error: 'Geçersiz istek parametreleri' }, 400);
  }

  const { sig, pubkey, ts } = parseResult.data;

  // Check timestamp freshness (+/- 60 sec)
  if (Math.abs(Date.now() - ts) > 60_000) {
    return c.json({ error: 'İstek zaman aşımına uğramış' }, 400);
  }

  // Verify signature: echo-leave-group|<groupId>|<ts>
  const payload = `echo-leave-group|${groupId}|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return c.json({ error: 'İmza doğrulanamadı' }, 401);
  }

  const userId = deriveUserId(pubkey);
  const groupDoId = c.env.GROUP_DO.idFromName(groupId.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const leaveRes = await groupStub.fetch('http://do/internal/leave', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });

  if (!leaveRes.ok) {
    const errData = (await leaveRes.json()) as { error?: string };
    return c.json(
      { error: errData.error ?? 'Gruptan ayrılamadı' },
      leaveRes.status as 400 | 403 | 404,
    );
  }

  await removeMembership(c.env, userId, groupId);

  return c.json({ success: true, groupId });
});

// Get active invite code for group (requires signed auth + group membership)
app.get('/api/groups/:id/invite', async (c) => {
  const groupId = c.req.param('id');
  if (!groupId) {
    return c.json({ error: 'Grup ID zorunludur' }, 400);
  }

  const auth = verifySignedHttpRequest(c.req, `invite:${groupId.toLowerCase()}`);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }

  const isMember = await isUserMemberOfGroup(c.env, auth.userId, groupId);
  if (!isMember) {
    return c.json({ error: 'Bu grubun üyesi değilsiniz' }, 403);
  }

  const res = await groupStubOf(c.env, groupId).fetch(
    `http://do/internal/invite?userId=${encodeURIComponent(auth.userId)}`,
  );
  return c.json((await res.json()) as object, res.status as 200 | 403 | 404);
});

// A new invite code; every earlier one stops working (owner only)
app.post('/api/groups/:id/invite/renew', async (c) => {
  const groupId = c.req.param('id');
  const auth = verifySignedHttpRequest(c.req, `invite-renew:${groupId.toLowerCase()}`);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  const res = await groupStubOf(c.env, groupId).fetch('http://do/internal/invite/renew', {
    method: 'POST',
    body: JSON.stringify({ userId: auth.userId }),
  });
  return c.json((await res.json()) as object, res.status as 200 | 403 | 404);
});

// Remove or ban a member; the invite code changes too, because they know it
app.on('DELETE', ['/api/groups/:id/members/:userId', '/api/groups/:id/bans/:userId'], async (c) => {
  const { id: groupId, userId: targetUserId } = c.req.param();
  const isBan = c.req.path.includes('/bans/');
  const auth = verifySignedHttpRequest(
    c.req,
    `${isBan ? 'member-ban' : 'member-remove'}:${groupId.toLowerCase()}:${targetUserId}`,
  );
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  const res = await groupStubOf(c.env, groupId).fetch('http://do/internal/members/remove', {
    method: 'POST',
    body: JSON.stringify({ userId: auth.userId, targetUserId, isBan }),
  });
  if (res.ok) await removeMembership(c.env, targetUserId, groupId);
  return c.json((await res.json()) as object, res.status as 200 | 403 | 404);
});

// User memberships (requires signed auth matching :userId)
app.get('/api/users/:userId/groups', async (c) => {
  const userId = c.req.param('userId');
  const auth = verifySignedHttpRequest(c.req, 'user-groups');
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  if (auth.userId !== userId) {
    return c.json({ error: 'Yalnızca kendi gruplarınızı görüntüleyebilirsiniz' }, 403);
  }

  const userDoId = c.env.USER_DO.idFromName(userId);
  const userStub = c.env.USER_DO.get(userDoId);
  const res = await userStub.fetch('http://do/internal/memberships');
  const memberships = (await res.json()) as { group_id: string; group_name: string }[];
  return c.json(
    memberships.map((m) => ({
      id: m.group_id,
      name: m.group_name,
    })),
  );
});

// Group WebSocket endpoint
app.get('/ws/group/:id', async (c) => {
  const groupId = c.req.param('id');
  if (!groupId) {
    return c.text('Group ID required', 400);
  }

  const groupDoId = c.env.GROUP_DO.idFromName(groupId.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const doUrl = new URL(c.req.url);
  doUrl.pathname = '/websocket';

  return groupStub.fetch(new Request(doUrl.toString(), c.req.raw));
});

// Attachment upload (requires signed auth + group membership)
app.post('/api/groups/:id/attachments', async (c) => {
  const groupId = c.req.param('id');
  if (!groupId) {
    return c.json({ error: 'Grup ID zorunludur' }, 400);
  }

  const auth = verifySignedHttpRequest(c.req, `attachment:${groupId.toLowerCase()}`);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }

  const isMember = await isUserMemberOfGroup(c.env, auth.userId, groupId);
  if (!isMember) {
    return c.json({ error: 'Bu grubun üyesi değilsiniz' }, 403);
  }

  const rawBody = await readJson(c, MAX_UPLOAD_BYTES);
  const parse = AttachmentUploadRequestSchema.safeParse(rawBody);
  if (!parse.success) {
    return c.json({ error: 'Geçersiz ek verisi' }, 400);
  }

  const groupDoId = c.env.GROUP_DO.idFromName(groupId.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  const res = await groupStub.fetch(
    `http://do/internal/attachments/upload?userId=${encodeURIComponent(auth.userId)}`,
    {
      method: 'POST',
      body: JSON.stringify(parse.data),
    },
  );

  const data = (await res.json()) as unknown;
  return c.json(data, res.status as 200 | 400 | 500);
});

// Attachment download / binary streaming (requires signed auth + group membership)
app.get('/api/groups/:id/attachments/:attachmentId', async (c) => {
  const groupId = c.req.param('id');
  const attachmentId = c.req.param('attachmentId');
  if (!groupId || !attachmentId) {
    return c.text('Group ID and Attachment ID are required', 400);
  }

  const auth = verifySignedHttpRequest(c.req, `attachment:${groupId.toLowerCase()}`);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }

  const isMember = await isUserMemberOfGroup(c.env, auth.userId, groupId);
  if (!isMember) {
    return c.json({ error: 'Bu grubun üyesi değilsiniz' }, 403);
  }

  const groupDoId = c.env.GROUP_DO.idFromName(groupId.toLowerCase());
  const groupStub = c.env.GROUP_DO.get(groupDoId);

  return groupStub.fetch(
    `http://do/internal/attachments/${encodeURIComponent(attachmentId)}?userId=${encodeURIComponent(auth.userId)}`,
  );
});

const MAX_QUERY_LENGTH = 500;

/**
 * v0.1.80 and older search without a signature, so for now one is only checked when it is there.
 * It becomes required once those versions are gone.
 */
function refuseSearch(c: Context): { status: 401 | 429; error: string } | null {
  let who = clientAddress(c);
  if (c.req.header('X-Echo-Sig')) {
    const auth = verifySignedHttpRequest(c.req, 'search');
    if (!auth.ok) return { status: 401, error: auth.error };
    who = auth.userId;
  }
  return searchLimiter.allows(who, Date.now())
    ? null
    : { status: 429, error: 'Çok fazla arama yapıldı, biraz bekle' };
}

// Giphy Search Proxy (uses GIPHY_API_KEY secret only — no hardcoded keys)
app.get('/api/giphy/search', async (c) => {
  const q = c.req.query('q')?.trim() || '';
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') ?? '', 10) || 25, 1), 50);
  const offset = Math.max(parseInt(c.req.query('offset') ?? '', 10) || 0, 0);
  const apiKey = c.env?.GIPHY_API_KEY?.trim();

  if (!apiKey) {
    return c.json({ results: [], configured: false });
  }
  const refusal = refuseSearch(c);
  if (refusal) return c.json({ results: [], error: refusal.error }, refusal.status);

  try {
    const endpoint = q
      ? `https://api.giphy.com/v1/gifs/search?api_key=${apiKey}&q=${encodeURIComponent(q)}&limit=${limit}&offset=${offset}&rating=g&lang=tr`
      : `https://api.giphy.com/v1/gifs/trending?api_key=${apiKey}&limit=${limit}&offset=${offset}&rating=g`;

    const res = await fetch(endpoint);
    if (!res.ok) {
      return c.json({ results: [] });
    }

    const data = (await res.json()) as {
      data?: Array<{
        id: string;
        title: string;
        images?: {
          original?: { url?: string; width?: string; height?: string };
          fixed_width?: { url?: string; width?: string; height?: string };
        };
      }>;
    };

    const results = (data.data || [])
      .map((item) => {
        const original = item.images?.original;
        const fixed = item.images?.fixed_width;
        if (!original?.url) return null;
        return {
          id: item.id,
          title: item.title || 'GIF',
          url: original.url,
          previewUrl: fixed?.url || original.url,
          width: parseInt(original.width || '300', 10) || 300,
          height: parseInt(original.height || '200', 10) || 200,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return c.json({ results });
  } catch (err) {
    console.warn('Giphy proxy error:', err);
    return c.json({ results: [] });
  }
});

// YouTube & Spotify Music Search Proxy (Zero API keys needed, fast & resilient)
app.get('/api/music/search', async (c) => {
  const q = c.req.query('q')?.trim() || '';
  if (!q || q.length > MAX_QUERY_LENGTH) {
    return c.json({ results: [] });
  }
  const refusal = refuseSearch(c);
  if (refusal) return c.json({ results: [], error: refusal.error }, refusal.status);

  let searchQuery = q;

  // 1. Direct Spotify URL resolution via public oEmbed and OpenGraph
  const spotifyMatch = q.match(
    /https?:\/\/(?:open\.)?spotify\.com\/(?:[a-zA-Z-]+\/)?(track|album|playlist|artist)\/([a-zA-Z0-9]+)/i,
  );
  if (spotifyMatch) {
    // Only the recognised part is fetched: the text around it could name any other site.
    const spotifyUrl = `https://open.spotify.com/${spotifyMatch[1]}/${spotifyMatch[2]}`;
    try {
      const oembedRes = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`,
      );
      if (oembedRes.ok) {
        const spotData = (await oembedRes.json()) as { title?: string };
        if (spotData.title) {
          searchQuery = spotData.title;
          try {
            const pageRes = await fetch(spotifyUrl, {
              headers: { 'User-Agent': 'facebookexternalhit/1.1' },
            });
            if (pageRes.ok) {
              const html = await pageRes.text();
              const titleMatch = html.match(/<title>([^<]+)<\/title>/);
              if (titleMatch && titleMatch[1]) {
                const rawTitle = titleMatch[1].replace(/\s*\|\s*Spotify/i, '').trim();
                const songLyricsMatch = rawTitle.match(/^(.+?)\s*-\s*song and lyrics by\s*(.+?)$/i);
                if (songLyricsMatch && songLyricsMatch[1] && songLyricsMatch[2]) {
                  searchQuery = `${songLyricsMatch[2]} - ${songLyricsMatch[1]}`;
                } else {
                  searchQuery = rawTitle;
                }
              }
            }
          } catch {
            // Keep oEmbed title
          }
        }
      }
    } catch {
      // Fallback to query
    }
  }

  // 2. Direct YouTube URL check (only if not a Spotify URL)
  if (!spotifyMatch) {
    const ytUrlMatch = q.match(
      /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i,
    );
    if (ytUrlMatch && ytUrlMatch[1]) {
      const videoId = ytUrlMatch[1];
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
        );
        if (oembedRes.ok) {
          const d = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          return c.json({
            results: [
              {
                id: videoId,
                title: d.title || 'YouTube Video',
                author: d.author_name || 'YouTube',
                duration: '0:00',
                durationSeconds: 0,
                thumbnailUrl: d.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                url: `https://www.youtube.com/watch?v=${videoId}`,
              },
            ],
          });
        }
      } catch {
        // Fallback
      }

      return c.json({
        results: [
          {
            id: videoId,
            title: 'YouTube Video',
            author: 'YouTube',
            duration: '0:00',
            durationSeconds: 0,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${videoId}`,
          },
        ],
      });
    }
  }

  // 3. Keyword Search on YouTube (for search queries or resolved Spotify songs)
  try {
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });

    if (!res.ok) {
      return c.json({ results: [] });
    }

    const html = await res.text();
    const match = html.match(/ytInitialData\s*=\s*({.+?});<\/script>/s);
    if (!match || !match[1]) {
      // Regex fallback if ytInitialData parse fails
      const idMatches = [...html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g)].map((m) => m[1]);
      const uniqueIds = [...new Set(idMatches)].slice(0, 8);
      const results = uniqueIds.map((id) => ({
        id,
        title: q,
        author: 'YouTube',
        duration: '0:00',
        durationSeconds: 0,
        thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      }));
      return c.json({ results });
    }

    const json = JSON.parse(match[1]);
    const contents =
      json.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents?.[0]?.itemSectionRenderer?.contents || [];

    const results: Array<{
      id: string;
      title: string;
      author: string;
      duration: string;
      durationSeconds: number;
      thumbnailUrl: string;
      url: string;
    }> = [];

    for (const item of contents) {
      const vr = item.videoRenderer;
      if (vr && vr.videoId) {
        const durStr = vr.lengthText?.simpleText || '0:00';
        let durSec = 0;
        const parts = durStr.split(':').map(Number);
        if (parts.length === 2 && !parts.some(isNaN)) {
          durSec = (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
        } else if (parts.length === 3 && !parts.some(isNaN)) {
          durSec = (parts[0] ?? 0) * 3600 + (parts[1] ?? 0) * 60 + (parts[2] ?? 0);
        }

        results.push({
          id: vr.videoId,
          title: vr.title?.runs?.[0]?.text || q,
          author: vr.ownerText?.runs?.[0]?.text || '',
          duration: durStr,
          durationSeconds: durSec,
          thumbnailUrl:
            vr.thumbnail?.thumbnails?.[0]?.url ||
            `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
        });

        if (results.length >= 8) break;
      }
    }

    return c.json({ results });
  } catch (err) {
    console.warn('YouTube search proxy error:', err);
    return c.json({ results: [] });
  }
});

// ── DM: User WebSocket endpoint ──────────────────────────────────────────────
// Auth: same signed header as group WS. Tags: [userId, displayName, color]

/** The public key of somebody we write to without being in a group together any more. */
app.get('/api/users/:id/pubkey', async (c) => {
  const auth = verifySignedHttpRequest(c.req, 'user-pubkey');
  if (!auth.ok) return c.json({ error: auth.error }, auth.status);
  const userId = c.req.param('id');
  if (!/^[a-z2-7]{26}$/.test(userId)) return c.json({ error: 'Geçersiz kullanıcı' }, 400);
  const stub = c.env.USER_DO.get(c.env.USER_DO.idFromName(userId));
  const response = await stub.fetch('http://do/internal/pubkey');
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.get('/ws/user', async (c) => {
  const userId = c.req.query('userId');
  const pubkey = c.req.query('pubkey');
  const ts = parseInt(c.req.query('ts') ?? '0', 10);
  const sig = c.req.query('sig') ?? '';
  const displayName = c.req.query('displayName') ?? 'Bilinmiyor';
  const color = c.req.query('color') ?? '#6366f1';

  if (!userId || !pubkey) {
    return c.text('userId and pubkey required', 400);
  }

  if (Math.abs(Date.now() - ts) > 60_000) {
    return c.text('Request expired', 400);
  }

  const derivedId = deriveUserId(pubkey);
  if (derivedId !== userId) {
    return c.text('userId mismatch', 401);
  }

  const payload = `echo-auth|user|${ts}`;
  if (!verifySignature(payload, sig, pubkey)) {
    return c.text('Invalid signature', 401);
  }

  const userDoId = c.env.USER_DO.idFromName(userId);
  const userStub = c.env.USER_DO.get(userDoId);

  // Register user as recently active for push update announcements (non-blocking)
  const registerPromise = getDeviceLinkDO(c.env)
    .fetch('http://do/internal/active-users/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    })
    .catch(() => {
      // Non-critical
    });
  try {
    c.executionCtx.waitUntil(registerPromise);
  } catch {
    void registerPromise;
  }

  // Build URL for UserDO WebSocket with user tags in query string
  const doUrl = new URL(c.req.url);
  doUrl.pathname = '/internal/ws';
  doUrl.search = `?userId=${encodeURIComponent(userId)}&displayName=${encodeURIComponent(displayName)}&color=${encodeURIComponent(color)}&pubkey=${encodeURIComponent(pubkey)}&appVersion=${encodeURIComponent(c.req.query('appVersion') ?? '')}`;

  return userStub.fetch(new Request(doUrl.toString(), c.req.raw));
});

// ── Admin: Announce new desktop release to all connected clients ──────────────

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

app.post('/api/admin/announce-update', async (c) => {
  const secret = c.env?.RELEASE_NOTIFY_SECRET;
  if (!secret || secret.trim().length === 0) {
    return c.json({ error: 'Update announcement secret is not configured' }, 503);
  }

  const authHeader = c.req.header('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !constantTimeEqual(token, secret)) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const rawBody = await readJson(c);

  const parsed = ServerAppUpdateAvailablePayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const registryStub = getDeviceLinkDO(c.env);
  const listRes = await registryStub.fetch('http://do/internal/active-users/list');
  const { userIds } = (await listRes.json()) as { userIds: string[] };

  let socketsNotified = 0;
  await Promise.allSettled(
    userIds.map(async (uid) => {
      const uStub = c.env.USER_DO.get(c.env.USER_DO.idFromName(uid));
      const res = await uStub.fetch('http://do/internal/notify-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (res.ok) {
        const data = (await res.json()) as { delivered?: number };
        socketsNotified += data.delivered ?? 0;
      }
    }),
  );

  return c.json({
    ok: true,
    version: parsed.data.version,
    usersChecked: userIds.length,
    socketsNotified,
  });
});

// ── DM: Get thread list (requires signed auth matching :userId) ──────────────

app.get('/api/users/:userId/dm-threads', async (c) => {
  const userId = c.req.param('userId');
  const auth = verifySignedHttpRequest(c.req, 'user-dm');
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  if (auth.userId !== userId) {
    return c.json({ error: 'Yalnızca kendi DM listenizi görüntüleyebilirsiniz' }, 403);
  }

  const userDoId = c.env.USER_DO.idFromName(userId);
  const userStub = c.env.USER_DO.get(userDoId);
  const res = await userStub.fetch('http://do/internal/dm/threads');
  const threads = await res.json();
  return c.json(threads);
});

export default app;

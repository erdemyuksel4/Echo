import { SealedIdentitySchema, UserProfileSchema } from '@echo/shared';
import { IdentityManager } from './identity';
import { appIpc } from './appIpc';
import { registerConversationKeysIpc } from './conversationKeys';
import { isAuthTarget, isSignable } from './signable';

const X25519_KEY = /^[0-9a-f]{64}$/i;
const NewIdentitySchema = UserProfileSchema.pick({ displayName: true, avatarColor: true });

export function registerIdentityIpc(): void {
  const identities = new IdentityManager();
  registerConversationKeysIpc(() => identities.ownKeys());

  appIpc.handle('identity:getState', () => identities.getState());
  appIpc.handle('identity:create', (_, input: unknown) => {
    const { displayName, avatarColor } = NewIdentitySchema.parse(input);
    return identities.create(displayName, avatarColor);
  });
  appIpc.handle('identity:rename', (_, displayName: unknown) =>
    typeof displayName === 'string' ? identities.rename(displayName) : null,
  );
  appIpc.handle('identity:startLink', () => identities.startLink());
  appIpc.handle('identity:finishLink', (_, input: unknown) =>
    identities.finishLink(SealedIdentitySchema.parse(input)),
  );
  appIpc.handle('identity:sealFor', (_, publicKey: unknown) =>
    typeof publicKey === 'string' && X25519_KEY.test(publicKey)
      ? identities.sealFor(publicKey)
      : null,
  );
  appIpc.handle('identity:signAuth', (_, input: unknown) => {
    const { targetId, timestamp } = (input ?? {}) as { targetId?: unknown; timestamp?: unknown };
    if (!isAuthTarget(targetId) || !Number.isSafeInteger(timestamp)) return null;
    return identities.signAuth(targetId, timestamp as number);
  });
  appIpc.handle('identity:signPayload', (_, input: unknown) => {
    const payload = (input as { payload?: unknown } | null)?.payload;
    if (isSignable(payload)) return identities.sign(payload);
    console.warn('[Echo Identity] Refused to sign an unknown kind of payload');
    return null;
  });
}

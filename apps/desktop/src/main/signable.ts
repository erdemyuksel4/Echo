/** Everything the page may have signed besides sign-ins. Anything else is refused. */
const SIGNABLE = [
  'echo-create-group',
  'echo-join-group',
  'echo-delete-group',
  'echo-leave-group',
  'echo-group-photo',
  'echo-profile',
];

const MAX_LENGTH = 1000;

export function isSignable(payload: unknown): payload is string {
  if (typeof payload !== 'string' || payload.length > MAX_LENGTH) return false;
  return SIGNABLE.some((kind) => payload.startsWith(`${kind}|`));
}

export function isAuthTarget(target: unknown): target is string {
  return typeof target === 'string' && /^[\w:.-]{1,200}$/.test(target);
}

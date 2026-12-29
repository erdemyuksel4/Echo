import {
  ClientGroupPhotoPayloadSchema,
  ClientGroupPhotoRequestPayloadSchema,
  deriveUserId,
  type GroupPhoto,
} from '@echo/shared';

type PhotoRoute =
  { kind: 'broadcast'; photo: GroupPhoto } | { kind: 'send'; toUserId: string; photo: GroupPhoto };

/**
 * Pictures only pass through: they are neither stored nor logged. Whoever may change it sends
 * their own to everybody. Any member may hand it to one person, who checks the signature.
 */
export function routeGroupPhoto(
  payload: unknown,
  groupId: string,
  senderId: string,
  mayChange: boolean,
): PhotoRoute | null {
  const parsed = ClientGroupPhotoPayloadSchema.safeParse(payload);
  if (!parsed.success) return null;
  const { targetUserId, photo } = parsed.data;
  if (photo.groupId.toLowerCase() !== groupId.toLowerCase()) return null;
  if (targetUserId) return { kind: 'send', toUserId: targetUserId, photo };
  return mayChange && deriveUserId(photo.pubkey) === senderId ? { kind: 'broadcast', photo } : null;
}

export function routeGroupPhotoRequest(
  payload: unknown,
  senderId: string,
): { toUserId: string; request: { fromUserId: string; knownUpdatedAt: number } } | null {
  const parsed = ClientGroupPhotoRequestPayloadSchema.safeParse(payload);
  if (!parsed.success || parsed.data.targetUserId === senderId) return null;
  const { targetUserId, knownUpdatedAt } = parsed.data;
  return { toUserId: targetUserId, request: { fromUserId: senderId, knownUpdatedAt } };
}

/** Senders can be anybody on the internet, so the list must not grow without end. */
const MAX_REMEMBERED = 1000;

/** Allows a number of events per sender and time window. Forgotten when the object sleeps. */
export class EventLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  allows(senderId: string, now: number): boolean {
    const window = this.windows.get(senderId);
    if (!window || now - window.start >= this.windowMs) {
      if (this.windows.size >= MAX_REMEMBERED) this.forgetOld(now);
      this.windows.set(senderId, { start: now, count: 1 });
      return true;
    }
    window.count += 1;
    return window.count <= this.limit;
  }

  /** Whether the limit is already used up, without counting another event. */
  isBlocked(senderId: string, now: number): boolean {
    const window = this.windows.get(senderId);
    return !!window && now - window.start < this.windowMs && window.count >= this.limit;
  }

  private forgetOld(now: number): void {
    for (const [senderId, window] of this.windows) {
      if (now - window.start >= this.windowMs) this.windows.delete(senderId);
    }
  }
}

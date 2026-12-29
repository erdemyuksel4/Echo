import { WsClientEvents as E } from '@echo/shared';
import { EventLimiter } from './groupPhoto';

/** Longer than any valid event; checked before parsing, so a huge one costs nothing. */
export const MAX_EVENT_LENGTH = 256 * 1024;

const WINDOW_MS = 10_000;

/** Far above what the app does, so only a broken or hostile client gets here. */
const LIMITS: Record<string, { events: string[]; perWindow: number }> = {
  change: {
    events: [
      E.MSG_EDIT,
      E.MSG_DELETE,
      E.REACT_ADD,
      E.REACT_REMOVE,
      E.CHANNEL_CREATE,
      E.CHANNEL_RENAME,
      E.CHANNEL_DELETE,
      E.MUSIC_ACTION,
      E.POLL_VOTE,
      E.POLL_END,
      E.ROLE_SAVE,
      E.ROLE_DELETE,
      E.MEMBER_ROLE,
      E.ROLE_EVERYONE,
      E.GROUP_SETTINGS,
      E.CHANNEL_ORDER,
      E.MEMBER_SILENCE,
      E.MEMBER_DISCONNECT,
      E.BANS_FETCH,
      E.BAN_REMOVE,
    ],
    perWindow: 40,
  },
  keys: { events: [E.KEYS_FETCH, E.KEYS_PUBLISH, E.KEYS_SHARE], perWindow: 40 },
  read: { events: [E.HISTORY_FETCH, E.THREAD_FETCH, E.VOICE_SYNC], perWindow: 120 },
  voice: {
    events: [E.VOICE_JOIN, E.VOICE_LEAVE, E.VOICE_STATE, E.SHARE_START, E.SHARE_STOP, E.TYPING],
    perWindow: 150,
  },
  // A call sends many network candidates at once, to every person in the channel.
  signal: { events: [E.VOICE_SIGNAL, E.SHARE_SIGNAL, E.FILE_SIGNAL], perWindow: 2000 },
  // Pointer movement of drawings and remote control
  pointer: {
    events: [
      E.SHARE_ANNOTATION_DRAW,
      E.SHARE_ANNOTATION_CLEAR,
      E.SHARE_RC_REQUEST,
      E.SHARE_RC_RESPONSE,
      E.SHARE_RC_EVENT,
      E.SHARE_RC_STOP,
    ],
    perWindow: 3000,
  },
};

export class EventRates {
  private readonly byEvent = new Map<string, EventLimiter>();

  constructor() {
    for (const { events, perWindow } of Object.values(LIMITS)) {
      const limiter = new EventLimiter(perWindow, WINDOW_MS);
      for (const event of events) this.byEvent.set(event, limiter);
    }
  }

  allows(event: string, userId: string, now: number): boolean {
    return this.byEvent.get(event)?.allows(userId, now) ?? true;
  }
}

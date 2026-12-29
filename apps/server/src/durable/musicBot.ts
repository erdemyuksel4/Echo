import {
  MAX_MUSIC_QUEUE,
  MusicPlaybackStateSchema,
  type ClientVoiceSignalPayload,
  type MusicPlaybackState,
  type MusicTrack,
  type ServerVoiceSignalPayload,
  type VoiceParticipant,
} from '@echo/shared';

type SqlValue = string | number | null;
interface Sql {
  exec(query: string, ...bindings: (string | number)[]): Iterable<Record<string, SqlValue>>;
}

const isBot = (userId: string): boolean => userId.startsWith('bot-');

/**
 * The music bot has no connection of its own: the client that plays the music ("host") speaks for
 * it. Returns who gets the signal, or null when it must be dropped.
 */
export function routeVoiceSignal(
  senderId: string,
  payload: ClientVoiceSignalPayload,
  hostUserId: string | undefined,
): { toUserId: string; signal: ServerVoiceSignalPayload } | null {
  const { channelId, targetUserId, signal, asBotId } = payload;
  if (isBot(targetUserId)) {
    if (!hostUserId || hostUserId === senderId) return null;
    return {
      toUserId: hostUserId,
      signal: { channelId, fromUserId: senderId, signal, targetBotId: targetUserId },
    };
  }
  // Only the host may speak as the bot.
  if (asBotId && (!isBot(asBotId) || hostUserId !== senderId)) return null;
  return {
    toUserId: targetUserId,
    signal: { channelId, fromUserId: asBotId ?? senderId, signal },
  };
}

/** Skipping a song keeps the music where it already plays, so nobody has to reconnect. */
export function pickMusicHost(
  current: string | undefined,
  requesterId: string,
  room: Map<string, VoiceParticipant> | undefined,
): string {
  return current && room?.has(current) ? current : requesterId;
}

/** Puts songs in the queue as far as they fit, and says whether any did. */
export function addToQueue(
  state: MusicPlaybackState,
  tracks: readonly MusicTrack[],
  who: { userId: string; displayName: string },
  now: number,
  playNow = false,
): boolean {
  const isIdle = state.status === 'stopped' || !state.currentTrack;
  const startsPlaying = playNow || isIdle;
  // The one that starts leaves the queue again.
  const room = MAX_MUSIC_QUEUE - state.queue.length + (startsPlaying ? 1 : 0);
  const added = tracks.slice(0, Math.max(0, room));
  if (added.length === 0) return false;
  state.queue = playNow ? [...added, ...state.queue] : [...state.queue, ...added];
  if (startsPlaying) {
    state.currentTrack = state.queue.shift() ?? null;
    state.status = 'playing';
    state.positionSeconds = 0;
    state.lastUpdatedTimestamp = now;
    state.hostUserId = who.userId;
    state.hostDisplayName = who.displayName;
  }
  return true;
}

/** Playback survives hibernation: the in-memory copy is lost whenever the object goes to sleep. */
export function saveMusicState(sql: Sql, state: MusicPlaybackState): void {
  if (state.status === 'stopped') {
    sql.exec(`DELETE FROM music_states WHERE channel_id = ?`, state.channelId);
    return;
  }
  sql.exec(
    `INSERT OR REPLACE INTO music_states (channel_id, state) VALUES (?, ?)`,
    state.channelId,
    JSON.stringify(state),
  );
}

export function loadMusicStates(sql: Sql): Map<string, MusicPlaybackState> {
  const states = new Map<string, MusicPlaybackState>();
  for (const row of sql.exec(`SELECT state FROM music_states`)) {
    try {
      const parsed = MusicPlaybackStateSchema.safeParse(JSON.parse(String(row.state)));
      if (parsed.success) states.set(parsed.data.channelId, parsed.data);
    } catch {
      // A damaged row only loses that channel's playback
    }
  }
  return states;
}

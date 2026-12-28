/** The part of a connection's state that says whether it holds a place in a voice channel. */
export interface VoiceConnection {
  userId: string;
  authenticated: boolean;
  /** One installation of the app; older versions do not send it. */
  deviceId?: string;
  voiceChannelId?: string;
}

/**
 * A place belongs to the connection that joined, not to the person: they can be online on another
 * device, or have restarted the app, without being in the channel.
 */
export function isPlaceHeld(
  connections: VoiceConnection[],
  userId: string,
  channelId: string,
): boolean {
  return connections.some(
    (c) => c.authenticated && c.userId === userId && c.voiceChannelId === channelId,
  );
}

/** Connections the same device had before this one; they are dead even if still open. */
export function findReplaced<T extends VoiceConnection>(
  others: T[],
  current: VoiceConnection,
): T[] {
  if (!current.deviceId) return [];
  return others.filter(
    (c) => c.authenticated && c.userId === current.userId && c.deviceId === current.deviceId,
  );
}

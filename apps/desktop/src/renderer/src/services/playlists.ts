import type { PlaylistContent } from '@echo/shared';
import { useAuthStore } from '../stores/useAuthStore';
import { wsService } from './websocket';

/** Null when it is private, empty or one of YouTube's personal mixes, which have no page. */
export const openPlaylist = (id: string): Promise<PlaylistContent | null> =>
  window.echoApi.music.openPlaylist(id).catch(() => null);

export function queuePlaylist(
  channelId: string,
  playlist: PlaylistContent,
  playNow: boolean,
): void {
  const { identity } = useAuthStore.getState();
  if (!identity) return;
  const { userId: addedByUserId, displayName: addedByName } = identity;
  const tracks = playlist.tracks.map((track) => ({ ...track, addedByUserId, addedByName }));
  wsService.sendMusicAction({ action: 'queue_add_many', channelId, tracks, playNow });
}

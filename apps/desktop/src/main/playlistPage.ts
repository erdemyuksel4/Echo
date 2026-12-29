import type { PlaylistContent, PlaylistTrack } from '@echo/shared';

const MAX_TRACKS = 100;
const VIDEO_ID = /^[\w-]{11}$/;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;

/** Every value with this name, wherever YouTube has put it, in the order of the page. */
function* findAll(value: unknown, name: string): Generator<unknown> {
  if (!isObject(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (key === name) yield child;
    else yield* findAll(child, name);
  }
}

const first = (value: unknown, name: string): unknown => findAll(value, name).next().value;

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** "3:55" or "1:02:03" in seconds, 0 for anything else. */
function secondsOf(clock: string): number {
  if (!/^\d+(:\d{2}){1,2}$/.test(clock)) return 0;
  return clock.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

function trackOf(item: unknown): PlaylistTrack | null {
  if (!isObject(item)) return null;
  const id = textOf(item.contentId);
  const badges = [...findAll(item.contentImage, 'thumbnailBadgeViewModel')];
  const duration = badges
    .map((badge) => (isObject(badge) ? textOf(badge.text) : ''))
    .find((text) => secondsOf(text) > 0);
  const title = textOf(first(first(item.metadata, 'title'), 'content'));
  // Deleted and private videos have no length. They would only stop the music.
  if (!VIDEO_ID.test(id) || !title || !duration) return null;
  return {
    id,
    title: title.slice(0, 300),
    author: textOf(first(first(item.metadata, 'metadataParts'), 'content')).slice(0, 100),
    duration,
    durationSeconds: secondsOf(duration),
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${id}`,
  };
}

/** The songs on YouTube's page of a playlist, which shows the first hundred. */
export function readPlaylistPage(html: string): PlaylistContent | null {
  const start = html.indexOf('{', html.indexOf('var ytInitialData'));
  const end = html.indexOf(';</script>', start);
  if (!html.includes('var ytInitialData') || start < 0 || end < 0) return null;
  let data: unknown;
  try {
    data = JSON.parse(html.slice(start, end));
  } catch {
    return null;
  }
  const tracks = [...findAll(data, 'lockupViewModel')]
    .map(trackOf)
    .filter((track) => track !== null)
    .slice(0, MAX_TRACKS);
  if (tracks.length === 0) return null;
  const title = textOf(first(first(data, 'playlistMetadataRenderer'), 'title'));
  return { title: title.slice(0, 200) || 'Çalma listesi', tracks };
}

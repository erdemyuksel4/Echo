import { expect, it } from 'vitest';
import { readPlaylistPage } from '../src/main/playlistPage';
import { playlistIdOf } from '../src/renderer/src/services/playlistLink';

const video = (id: string, title: string, badge: string): unknown => ({
  lockupViewModel: {
    contentId: id,
    contentImage: { overlays: [{ thumbnailBadgeViewModel: { text: badge } }] },
    metadata: {
      lockupMetadataViewModel: {
        title: { content: title },
        metadata: { rows: [{ metadataParts: [{ text: { content: 'Sanatçı' } }] }] },
      },
    },
  },
});

const page = (items: unknown[]): string =>
  `<script>var ytInitialData = ${JSON.stringify({
    contents: items,
    metadata: { playlistMetadataRenderer: { title: 'Yaz' } },
  })};</script>`;

it('reads the songs of a playlist in order and leaves out what cannot be played', () => {
  const content = readPlaylistPage(
    page([
      video('aaaaaaaaaaa', 'Bir', '3:55'),
      video('bbbbbbbbbbb', '[Private video]', ''),
      video('ccccccccccc', 'Üç', '1:02:03'),
      video('../../evil', 'Kötü', '1:00'),
    ]),
  );
  expect(content?.title).toBe('Yaz');
  expect(content?.tracks.map((t) => [t.id, t.title, t.author, t.durationSeconds])).toEqual([
    ['aaaaaaaaaaa', 'Bir', 'Sanatçı', 235],
    ['ccccccccccc', 'Üç', 'Sanatçı', 3723],
  ]);
});

it('says so when there is no playlist on the page', () => {
  expect(readPlaylistPage('<html></html>')).toBeNull();
  expect(readPlaylistPage(page([]))).toBeNull();
  expect(readPlaylistPage('var ytInitialData = {broken;</script>')).toBeNull();
});

it('recognises links to playlists on YouTube only', () => {
  expect(playlistIdOf('https://www.youtube.com/playlist?list=PLabc_-1')).toBe('PLabc_-1');
  expect(playlistIdOf('music.youtube.com/playlist?list=OLAK5uy_x&si=1')).toBe('OLAK5uy_x');
  expect(playlistIdOf(' https://youtu.be/fOT0BUpITw8?list=PLabc ')).toBe('PLabc');
  expect(playlistIdOf('https://www.youtube.com/watch?v=fOT0BUpITw8')).toBeNull();
  expect(playlistIdOf('https://evil.example/playlist?list=PLabc')).toBeNull();
  expect(playlistIdOf('tarkan list=PLabc')).toBeNull();
  expect(playlistIdOf('https://www.youtube.com/playlist?list=a%26b')).toBeNull();
});

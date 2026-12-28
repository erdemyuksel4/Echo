import { expect, it } from 'vitest';
import type { Attachment } from '@echo/shared';
import { quotePreview } from '../src/renderer/src/services/quotes';

const file = (over: Partial<Attachment>): Attachment => ({
  id: 'a',
  type: 'image',
  name: 'kedi.png',
  url: 'https://example.com/kedi.png',
  mimeType: 'image/png',
  size: 1,
  ...over,
});

it('shows the picture of a message without text', () => {
  expect(quotePreview('', { attachments: [file({})] })).toEqual({
    text: 'Görsel',
    picture: { url: 'https://example.com/kedi.png', isSpoiler: false },
  });
});

it('keeps spoilers covered', () => {
  const hidden = quotePreview('bu ||gizli||', { attachments: [file({ name: 'SPOILER_k.png' })] });
  expect(hidden.picture?.isSpoiler).toBe(true);
  expect(hidden.text).not.toContain('gizli');
});

it('shows a linked GIF instead of its address, also without the original', () => {
  const preview = quotePreview('https://media.giphy.com/media/abc/giphy.gif');
  expect(preview.text).toBe('Görsel');
  expect(preview.picture?.url).toContain('giphy');
});

it('names files and says so when the original is not known', () => {
  expect(quotePreview('', { attachments: [file({ type: 'file', name: 'a.zip' })] }).text).toBe(
    'Dosya: a.zip',
  );
  expect(quotePreview('').text).toBe('Görsel veya dosya');
  expect(quotePreview('selam').text).toBe('selam');
});

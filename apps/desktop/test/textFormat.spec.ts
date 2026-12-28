import { expect, it } from 'vitest';
import { applyFormat, formatOfKey } from '../src/renderer/src/services/textFormat';

it('puts marks around the selection and keeps it selected', () => {
  expect(applyFormat('bu gizli not', 3, 8, 'spoiler')).toEqual({
    text: 'bu ||gizli|| not',
    start: 5,
    end: 10,
  });
});

it('leaves the cursor between the marks when nothing is selected', () => {
  expect(applyFormat('ab', 2, 2, 'bold')).toEqual({ text: 'ab****', start: 4, end: 4 });
});

it('switches the format of the whole line on and off', () => {
  const on = applyFormat('selam', 5, 5, 'heading');
  expect(on).toEqual({ text: '# selam', start: 7, end: 7 });
  expect(applyFormat(on.text, on.start, on.end, 'heading').text).toBe('selam');
});

it('knows the keys, but not what AltGr types', () => {
  const key = { key: 'b', ctrlKey: true, altKey: false, shiftKey: false };
  expect(formatOfKey(key)).toBe('bold');
  expect(formatOfKey({ ...key, key: 'ı' })).toBe('italic');
  expect(formatOfKey({ ...key, altKey: true })).toBeNull();
  expect(formatOfKey({ ...key, ctrlKey: false })).toBeNull();
});

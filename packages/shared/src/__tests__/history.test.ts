import { describe, expect, it } from 'vitest';
import { byId, byTime, mergeHistory } from '../conversation';

const message = (n: number, text = '') => ({ id: String(n).padStart(4, '0'), createdAt: n, text });
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => message(from + i));
const numbers = (messages: { createdAt: number }[]) => messages.map((m) => m.createdAt);

describe('mergeHistory', () => {
  it('shows the first page of a conversation', () => {
    const merged = mergeHistory([], range(5, 9), true, byId);
    expect(numbers(merged.messages)).toEqual([5, 6, 7, 8, 9]);
    expect(merged.hasOlder).toBe(true);
  });

  it('puts an older page in front', () => {
    const merged = mergeHistory(range(5, 9), range(1, 4), false, byId);
    expect(numbers(merged.messages)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(merged.hasOlder).toBe(false);
  });

  it('keeps what was loaded before the newest page', () => {
    const merged = mergeHistory(range(1, 9), range(5, 12), true, byId);
    expect(numbers(merged.messages)).toEqual(numbers(range(1, 12)));
    expect(merged.hasOlder).toBeUndefined();
  });

  it('removes messages that were deleted while we were away', () => {
    const page = [message(5), message(7), message(8)];
    expect(numbers(mergeHistory(range(1, 8), page, true, byId).messages)).toEqual([
      1, 2, 3, 4, 5, 7, 8,
    ]);
  });

  it('takes changed messages from the server', () => {
    const merged = mergeHistory([message(1, 'old')], [message(1, 'new')], false, byTime);
    expect(merged.messages).toEqual([message(1, 'new')]);
  });

  it('does not hide a gap when more was missed than fits on a page', () => {
    const merged = mergeHistory(range(1, 5), range(50, 60), true, byId);
    expect(numbers(merged.messages)).toEqual(numbers(range(50, 60)));
    expect(merged.hasOlder).toBe(true);
  });

  it('sees the gap although a new message arrived before the page', () => {
    const merged = mergeHistory([...range(1, 5), message(60)], range(50, 60), true, byId);
    expect(numbers(merged.messages)).toEqual(numbers(range(50, 60)));
  });

  it('keeps messages that arrived after the page', () => {
    const merged = mergeHistory([message(3), message(4)], range(1, 3), false, byId);
    expect(numbers(merged.messages)).toEqual([1, 2, 3, 4]);
  });

  it('keeps everything on an empty page', () => {
    const merged = mergeHistory(range(1, 2), [], false, byId);
    expect(numbers(merged.messages)).toEqual([1, 2]);
    expect(merged.hasOlder).toBe(false);
  });
});

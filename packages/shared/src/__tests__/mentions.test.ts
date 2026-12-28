import { describe, expect, it } from 'vitest';
import { isMentioned } from '../mentions';

describe('isMentioned', () => {
  it('finds the name wherever it stands', () => {
    for (const text of ['@Deniz', 'selam @Deniz!', "@Deniz'e sor", '(@deniz)', '@DENİZ bak']) {
      expect(isMentioned(text, 'Deniz')).toBe(true);
    }
    expect(isMentioned('@Ali Can gelsin', 'Ali Can')).toBe(true);
  });

  it('knows both ways to address everybody', () => {
    expect(isMentioned('@herkes gelsin', 'Deniz')).toBe(true);
    expect(isMentioned('@everyone', 'Deniz')).toBe(true);
    expect(isMentioned('@Herkes', undefined)).toBe(true);
  });

  it('ignores longer names, addresses and plain words', () => {
    for (const text of ['Deniz geldi', '@Denizhan', 'posta@deniz.com', '@herkesin', '']) {
      expect(isMentioned(text, 'Deniz')).toBe(false);
    }
  });

  it('treats special characters in names as text', () => {
    expect(isMentioned('@a.b', 'a.b')).toBe(true);
    expect(isMentioned('@axb', 'a.b')).toBe(false);
  });
});

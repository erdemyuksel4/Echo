import { describe, expect, it } from 'vitest';
import { parseEnvelope } from '../src/durable/envelope';
import { EventLimiter } from '../src/durable/groupPhoto';
import { takeFromQuota } from '../src/durable/quota';
import { EventRates, MAX_EVENT_LENGTH } from '../src/durable/rateLimits';
import { testSql } from './sqlite';

describe('incoming events', () => {
  it('are read only when they are an envelope of a sane size', () => {
    expect(parseEnvelope('{"v":1,"t":"typing","id":"a","d":{"x":1}}')).toEqual({
      v: 1,
      t: 'typing',
      id: 'a',
      d: { x: 1 },
    });
    for (const bad of ['null', '5', '"x"', '[]', '{}', '{"t":5}', '{broken']) {
      expect(parseEnvelope(bad)).toBeNull();
    }
    expect(parseEnvelope(JSON.stringify({ t: 'x', d: 'a'.repeat(MAX_EVENT_LENGTH) }))).toBeNull();
    expect(parseEnvelope(JSON.stringify({ t: 'x', id: 'a'.repeat(65) }))?.id).toBeUndefined();
  });

  it('are limited per person and kind', () => {
    const rates = new EventRates();
    for (let i = 0; i < 40; i++) expect(rates.allows('msg.delete', 'ada', 0)).toBe(true);
    expect(rates.allows('msg.edit', 'ada', 0)).toBe(false);
    expect(rates.allows('msg.edit', 'bob', 0)).toBe(true);
    expect(rates.allows('voice.signal', 'ada', 0)).toBe(true);
    expect(rates.allows('msg.edit', 'ada', 10_000)).toBe(true);
  });
});

describe('limits', () => {
  it('forget senders whose time is over', () => {
    const limiter = new EventLimiter(1, 1000);
    for (let i = 0; i < 1000; i++) limiter.allows(`old-${i}`, 0);
    expect(limiter.allows('new', 5000)).toBe(true);
    expect(limiter.isBlocked('new', 5000)).toBe(true);
    expect(limiter.isBlocked('new', 6000)).toBe(false);
    expect(limiter.allows('old-1', 5000)).toBe(true);
  });

  it('last while the object sleeps when they are stored', () => {
    const sql = testSql('');
    const take = (now: number) => takeFromQuota(sql, 'turn', 2, 1000, now);
    expect([take(0), take(1), take(2), take(999)]).toEqual([true, true, false, false]);
    expect(take(1000)).toBe(true);
  });
});

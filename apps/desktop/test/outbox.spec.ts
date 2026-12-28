import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Outbox } from '../src/renderer/src/services/outbox';
import { useOutboxStore, type OutgoingMessage } from '../src/renderer/src/stores/useOutboxStore';

const text = (content: string, groupId: string | null = 'g') => ({
  groupId,
  conversationId: 'c',
  threadId: null,
  content,
  replyTo: null,
  attachments: [],
});

let isConnected = true;
let delivered: OutgoingMessage[] = [];
let outbox: Outbox;
const waiting = () => useOutboxStore.getState().messages;

beforeEach(() => {
  vi.useFakeTimers();
  isConnected = true;
  delivered = [];
  useOutboxStore.setState({ messages: [] });
  outbox = new Outbox((message) => {
    if (isConnected) delivered.push(message);
    return isConnected;
  });
});
afterEach(() => vi.useRealTimers());

describe('Outbox', () => {
  it('forgets a message once the server has confirmed it', () => {
    outbox.send(text('selam'));
    expect(outbox.confirm(delivered[0]!.id)).toBe(true);
    expect(waiting()).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(waiting()).toEqual([]);
  });

  it('keeps what was written offline and sends it in order', () => {
    isConnected = false;
    outbox.send(text('bir'));
    outbox.send(text('iki'));
    outbox.send(text('başka grup', 'other'));
    vi.advanceTimersByTime(60_000);
    expect(waiting().map((m) => m.status)).toEqual(['sending', 'sending', 'sending']);
    isConnected = true;
    outbox.resume('g');
    expect(delivered.map((m) => m.content)).toEqual(['bir', 'iki']);
  });

  it('repeats an unanswered message with the same id after a reconnect', () => {
    outbox.send(text('selam'));
    outbox.pause('g');
    vi.advanceTimersByTime(60_000);
    outbox.resume('g');
    expect(delivered).toHaveLength(2);
    expect(delivered[1]!.id).toBe(delivered[0]!.id);
  });

  it('marks a message as failed when no answer comes', () => {
    outbox.send(text('selam'));
    vi.advanceTimersByTime(15_000);
    expect(waiting()[0]).toMatchObject({ status: 'failed', note: 'Sunucu yanıt vermedi.' });
  });

  it('does not repeat a message the server no longer recognises', () => {
    outbox.send(text('selam'));
    outbox.pause('g');
    vi.advanceTimersByTime(11 * 60_000);
    outbox.resume('g');
    expect(delivered).toHaveLength(1);
    expect(waiting()[0]!.status).toBe('failed');
    outbox.retry(delivered[0]!.id);
    expect(delivered[1]!.id).not.toBe(delivered[0]!.id);
    expect(waiting()).toHaveLength(1);
  });

  it('sends again by itself after a rate limit', () => {
    outbox.send(text('selam'));
    const { id } = delivered[0]!;
    outbox.postpone(id, 3000);
    vi.advanceTimersByTime(2999);
    expect(delivered).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(delivered.map((m) => m.id)).toEqual([id, id]);
  });

  it('keeps a refused message until it is retried or thrown away', () => {
    outbox.send(text('selam'));
    const { id } = delivered[0]!;
    expect(outbox.refuse(id, 'Olmadı')).toBe(true);
    outbox.resume('g');
    expect(delivered).toHaveLength(1);
    outbox.retry(id);
    expect(delivered).toHaveLength(2);
    outbox.discard(id);
    expect(waiting()).toEqual([]);
  });

  it('ignores answers to messages of other devices', () => {
    expect(outbox.confirm(undefined)).toBe(false);
    expect(outbox.confirm('unknown')).toBe(false);
    expect(outbox.refuse('unknown', '')).toBe(false);
  });

  describe('with messages that are encrypted first', () => {
    const settle = () => vi.advanceTimersByTimeAsync(0);

    it('sends them in the order they were written', async () => {
      const sent: string[] = [];
      const ready = new Map<string, () => void>();
      outbox = new Outbox(async ({ content }) => {
        await new Promise<void>((resolve) => ready.set(content, resolve));
        return () => sent.push(content) > 0;
      });
      outbox.send(text('resimli'));
      outbox.send(text('kısa'));
      ready.get('kısa')?.();
      await settle();
      expect(sent).toEqual([]);
      ready.get('resimli')?.();
      await settle();
      expect(sent).toEqual(['resimli', 'kısa']);
    });

    it('says why one could not be encrypted and goes on with the next', async () => {
      const sent: string[] = [];
      outbox = new Outbox(async ({ content }) => {
        if (content === 'bir') throw new Error('Anahtar yok.');
        return () => sent.push(content) > 0;
      });
      outbox.send(text('bir'));
      outbox.send(text('iki'));
      await settle();
      expect(waiting()[0]).toMatchObject({ status: 'failed', note: 'Anahtar yok.' });
      expect(sent).toEqual(['iki']);
    });

    it('does not send one twice when the connection returns meanwhile', async () => {
      let sent = 0;
      outbox = new Outbox(async () => () => ++sent > 0);
      outbox.send(text('selam'));
      outbox.resume('g');
      await settle();
      expect(sent).toBe(1);
    });
  });
});

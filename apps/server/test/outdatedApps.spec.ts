import { describe, expect, it } from 'vitest';
import { isWriting, readableByOldApps } from '../src/durable/outdatedApps';

const sealed = `e2ee:v2:${'a'.repeat(32)}:${'B+/'.repeat(20)}`;

describe('apps without encryption', () => {
  it('get a sentence in place of encrypted text, and valid JSON', () => {
    const payload = JSON.stringify({
      d: { messages: [{ content: sealed, id: '1' }, { content: 'düz' }] },
    });
    const { d } = JSON.parse(readableByOldApps(payload)) as {
      d: { messages: { content: string; id?: string }[] };
    };
    expect(d.messages[0]).toMatchObject({ id: '1' });
    expect(d.messages[0]!.content).toContain('güncelle');
    expect(d.messages[1]!.content).toBe('düz');
  });

  it('may do everything but write', () => {
    expect(['msg.send', 'msg.edit', 'dm.send'].every(isWriting)).toBe(true);
    expect(isWriting('voice.join')).toBe(false);
  });
});

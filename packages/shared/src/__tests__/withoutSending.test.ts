import { describe, expect, it } from 'vitest';
import { FileSignalSchema, withoutSending } from '../fileTransfer';

const id = 'a'.repeat(32);

describe('file signals of somebody who may not send files', () => {
  it('cannot accept, announce or offer', () => {
    const accepted = { type: 'file-answer', id, answer: 'accepted' };
    expect(FileSignalSchema.safeParse(accepted).success).toBe(true);
    expect(withoutSending(accepted)).toMatchObject({ answer: 'denied' });
    const ready = { type: 'file-ready', id };
    expect(FileSignalSchema.safeParse(ready).success).toBe(true);
    expect(withoutSending(ready)).toBeNull();
    const offer = { type: 'file-sdp', id, session: 's1', sdp: { type: 'offer', sdp: 'v=0' } };
    expect(FileSignalSchema.safeParse(offer).success).toBe(true);
    expect(withoutSending(offer)).toBeNull();
    expect(withoutSending({ type: 'something' })).toBeNull();
  });

  it('can still get files from others', () => {
    const ask = { type: 'file-ask', id };
    const answer = { type: 'file-sdp', id, session: 's1', sdp: { type: 'answer', sdp: 'v=0' } };
    expect(withoutSending(ask)).toEqual(ask);
    expect(withoutSending(answer)).toMatchObject({ sdp: { type: 'answer' } });
  });
});

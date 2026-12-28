import { describe, expect, it } from 'vitest';
import { NameStyleSchema, randomNameColor } from '../nameStyle';
import { PollDraftSchema, pollText } from '../poll';
import { ClientMsgSendPayloadSchema } from '../schemas/protocol';

describe('name style', () => {
  it('gives an id always the same color, and different ids different ones', () => {
    expect(randomNameColor('ada')).toBe(randomNameColor('ada'));
    const colors = Array.from({ length: 200 }, (_, i) => randomNameColor(`user-${i}`));
    expect(new Set(colors).size).toBe(15);
  });

  it('drops only a choice it does not know', () => {
    const style = { color: 'sky', font: 'from-a-newer-version', updatedAt: 5 };
    expect(NameStyleSchema.parse(style)).toEqual({ color: 'sky', font: null, updatedAt: 5 });
  });
});

describe('polls', () => {
  const draft = {
    question: 'Ne zaman?',
    answers: ['Bugün', 'Yarın'],
    hours: 24,
    isMultiple: false,
  };

  it('need a question, two answers and a known duration', () => {
    expect(PollDraftSchema.safeParse(draft).success).toBe(true);
    for (const wrong of [
      { question: '  ' },
      { answers: ['Bugün'] },
      { answers: ['Bugün', ' '] },
      { answers: Array(11).fill('x') },
      { answers: ['a', 'x'.repeat(56)] },
      { hours: 5 },
    ]) {
      expect(PollDraftSchema.safeParse({ ...draft, ...wrong }).success).toBe(false);
    }
  });

  it('are a message without any other text, and readable as text', () => {
    const poll = PollDraftSchema.parse(draft);
    expect(ClientMsgSendPayloadSchema.safeParse({ channelId: 'c', poll }).success).toBe(true);
    expect(ClientMsgSendPayloadSchema.safeParse({ channelId: 'c' }).success).toBe(false);
    expect(pollText(poll)).toBe('📊 Ne zaman?\n1. Bugün\n2. Yarın');
  });
});

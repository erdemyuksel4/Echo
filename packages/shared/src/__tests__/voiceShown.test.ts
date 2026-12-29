import { describe, expect, it } from 'vitest';
import { ClientVoiceJoinPayloadSchema, shownParticipants, VoiceParticipantSchema } from '../index';

describe('people in a voice channel', () => {
  const person = (userId: string, isConnecting?: boolean) =>
    VoiceParticipantSchema.parse({ userId, displayName: userId, isConnecting });

  it('are shown once they are connected', () => {
    const list = [person('ada'), person('bora', true), person('cem', false)];
    expect(shownParticipants(list).map((p) => p.userId)).toEqual(['ada', 'cem']);
    expect(shownParticipants(undefined)).toEqual([]);
  });

  it('count as connected when an older app says nothing about it', () => {
    expect(ClientVoiceJoinPayloadSchema.parse({ channelId: 'c' }).isConnecting).toBeUndefined();
  });
});

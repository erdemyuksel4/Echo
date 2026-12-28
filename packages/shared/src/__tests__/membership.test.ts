import { describe, expect, it } from 'vitest';
import { ClientMemberRenamePayloadSchema, DmDeleteThreadPayloadSchema } from '../schemas/protocol';

describe('renaming a member', () => {
  it('uses the same limits as the first name', () => {
    expect(ClientMemberRenamePayloadSchema.parse({ displayName: '  Ada ' })).toEqual({
      displayName: 'Ada',
    });
    for (const displayName of ['', ' a ', 'a'.repeat(33), 5]) {
      expect(ClientMemberRenamePayloadSchema.safeParse({ displayName }).success).toBe(false);
    }
  });
});

describe('deleting a conversation', () => {
  it('needs exactly one person', () => {
    expect(DmDeleteThreadPayloadSchema.safeParse({ peerId: 'abc' }).success).toBe(true);
    for (const peerId of ['', 'a'.repeat(129), ['a', 'b'], undefined]) {
      expect(DmDeleteThreadPayloadSchema.safeParse({ peerId }).success).toBe(false);
    }
  });
});

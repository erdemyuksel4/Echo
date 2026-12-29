import { UserAudioState } from '@echo/shared';
import { describe, expect, it } from 'vitest';
import { afterDeafenButton, afterMuteButton } from '../src/renderer/src/services/muteState';

const idle = { isMuted: false, isDeafened: false };
const muted = { isMuted: true, isDeafened: false };
const deafened = { isMuted: true, isDeafened: true };

describe('mute and deafen buttons', () => {
  it('switches the microphone off and on', () => {
    expect(afterMuteButton(idle)).toBe(UserAudioState.MUTED);
    expect(afterMuteButton(muted)).toBe(UserAudioState.IDLE);
  });

  it('ends deafening when the microphone is turned on', () => {
    expect(afterMuteButton(deafened)).toBe(UserAudioState.IDLE);
  });

  it('keeps the microphone as it was before deafening', () => {
    expect(afterDeafenButton(idle, false)).toBe(UserAudioState.DEAFENED);
    expect(afterDeafenButton(deafened, false)).toBe(UserAudioState.IDLE);
    expect(afterDeafenButton(deafened, true)).toBe(UserAudioState.MUTED);
  });
});

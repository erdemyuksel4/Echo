import { UserAudioState } from '@echo/shared';

export interface MuteState {
  isMuted: boolean;
  isDeafened: boolean;
}

/** Whoever turns the microphone on wants to take part, so that ends deafening too. */
export const afterMuteButton = ({ isMuted, isDeafened }: MuteState): UserAudioState =>
  isMuted || isDeafened ? UserAudioState.IDLE : UserAudioState.MUTED;

/** The microphone stays off afterwards if it already was before deafening. */
export function afterDeafenButton(state: MuteState, wasMutedBefore: boolean): UserAudioState {
  if (!state.isDeafened) return UserAudioState.DEAFENED;
  return wasMutedBefore ? UserAudioState.MUTED : UserAudioState.IDLE;
}

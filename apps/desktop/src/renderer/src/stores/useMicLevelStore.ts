import { create } from 'zustand';

const STEPS = 50;

/**
 * How loud the microphone is, from 0 to 1. It changes many times a second, so it has a store of its
 * own: in the voice store it would draw everything anew that shows anything about the call.
 */
export const useMicLevelStore = create<{ level: number }>(() => ({ level: 0 }));

export function setMicLevel(exact: number): void {
  const level = Math.round(Math.min(1, exact) * STEPS) / STEPS;
  if (useMicLevelStore.getState().level !== level) useMicLevelStore.setState({ level });
}

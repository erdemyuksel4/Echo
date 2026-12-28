import { expect, it } from 'vitest';
import { atVoiceLevel } from '../src/renderer/src/services/voiceSounds';

const RATE = 24_000;
const tone = (peak: number, seconds = 1): Float32Array<ArrayBuffer> =>
  Float32Array.from({ length: RATE * seconds }, (_, i) => peak * Math.sin(i / 5));
const rms = (samples: Float32Array): number =>
  Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);

it('makes loud and quiet sounds equally loud', () => {
  expect(rms(atVoiceLevel(tone(0.6), 1))).toBeCloseTo(0.1, 2);
  expect(rms(atVoiceLevel(tone(0.05), 1))).toBeCloseTo(0.1, 2);
});

it('follows the chosen level', () => {
  expect(rms(atVoiceLevel(tone(0.6), 0.5))).toBeCloseTo(0.05, 2);
});

it('is not fooled by silence around a loud moment', () => {
  const samples = new Float32Array(RATE * 3);
  samples.set(tone(0.6, 0.5), RATE);
  expect(rms(atVoiceLevel(samples, 1).slice(RATE, RATE * 1.5))).toBeCloseTo(0.1, 2);
});

it('never distorts a short click and leaves silence alone', () => {
  const click = new Float32Array(RATE);
  click[100] = 0.6;
  expect(Math.max(...atVoiceLevel(click, 1.5))).toBeLessThanOrEqual(0.6001);
  expect(rms(atVoiceLevel(new Float32Array(RATE), 1))).toBe(0);
});

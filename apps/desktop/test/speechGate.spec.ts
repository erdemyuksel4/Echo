import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SAMPLE_RATE = 48_000;
const BLOCK = 128;

interface Processor {
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
type ProcessorClass = new (options: object) => Processor;

function loadGate(): ProcessorClass {
  const path = '../src/renderer/src/services/rnnoise/speechGateWorklet.js';
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const registered: ProcessorClass[] = [];
  runInNewContext(source, {
    sampleRate: SAMPLE_RATE,
    AudioWorkletProcessor: class {},
    registerProcessor: (_name: string, processor: ProcessorClass) => registered.push(processor),
  });
  return registered[0]!;
}

function tone(frequency: number, amplitude = 0.1): Float32Array {
  const step = (2 * Math.PI * frequency) / SAMPLE_RATE;
  return Float32Array.from({ length: SAMPLE_RATE }, (_, i) => amplitude * Math.sin(step * i));
}

const mix = (...signals: Float32Array[]): Float32Array =>
  signals[0]!.map((_, i) => signals.reduce((sum, signal) => sum + signal[i]!, 0));

function run(clean: Float32Array, raw: Float32Array, restoreHighBand: boolean): Float32Array {
  const gate = new (loadGate())({ processorOptions: { restoreHighBand } });
  const result = new Float32Array(clean.length);
  for (let i = 0; i + BLOCK <= clean.length; i += BLOCK) {
    const output = new Float32Array(BLOCK);
    gate.process([[clean.subarray(i, i + BLOCK)], [raw.subarray(i, i + BLOCK)]], [[output]]);
    result.set(output, i);
  }
  return result;
}

/** Amplitude of one frequency in the second half, once everything has settled. */
function amplitude(signal: Float32Array, frequency: number): number {
  const step = (2 * Math.PI * frequency) / SAMPLE_RATE;
  const start = SAMPLE_RATE / 2;
  const length = SAMPLE_RATE / 4;
  let re = 0;
  let im = 0;
  for (let i = start; i < start + length; i++) {
    re += signal[i]! * Math.cos(step * i);
    im += signal[i]! * Math.sin(step * i);
  }
  return (2 * Math.hypot(re, im)) / length;
}

describe('speech gate', () => {
  const vowel = tone(500);
  const sibilant = tone(5500);
  const air = tone(11_000);

  it('puts back what the denoiser dropped above 8 kHz', () => {
    const output = run(mix(vowel, sibilant), mix(vowel, sibilant, air), true);
    expect(amplitude(output, 11_000)).toBeCloseTo(0.1, 2);
    expect(amplitude(output, 500)).toBeCloseTo(0.1, 2);
  });

  it('leaves the high band out for a denoiser that keeps it', () => {
    const output = run(mix(vowel, sibilant), mix(vowel, sibilant, air), false);
    expect(amplitude(output, 11_000)).toBeLessThan(0.001);
  });

  it('keeps the high part of noise out while someone speaks', () => {
    const output = run(mix(vowel, tone(5500, 0.01)), mix(vowel, sibilant, air), true);
    expect(amplitude(output, 500)).toBeCloseTo(0.1, 2);
    expect(amplitude(output, 11_000)).toBeLessThan(0.002);
  });

  it('stays closed when only noise is there', () => {
    const output = run(new Float32Array(SAMPLE_RATE), mix(sibilant, air), true);
    expect(Math.max(...output)).toBe(0);
  });
});

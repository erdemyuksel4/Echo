/* global AudioWorkletProcessor, registerProcessor, sampleRate */
// Silences what the neural denoiser leaves behind between sentences, such as key clicks.
//
// Input 0 is the denoised microphone, input 1 the same signal before denoising (time-aligned).
// The denoiser passes speech almost unchanged but removes most of a key click, so the ratio of
// the two levels tells them apart. Unlike a loudness threshold, this also works for quiet voices.
//
// GTCRN works at 16 kHz and drops everything above 8 kHz. With `restoreHighBand` that part is
// taken from input 1 again.

const FRAME_SECONDS = 0.01;
const SMOOTHING_FRAMES = 5;
const OPEN_RATIO = 10 ** (-6 / 10);
const CLOSE_RATIO = 10 ** (-12 / 10);
const MIN_POWER = 10 ** (-62 / 10);
const FRAMES_TO_OPEN = 2;
const HOLD_FRAMES = 20;
// The output is delayed so that the gate is already open when the first syllable arrives.
const LOOKAHEAD_SECONDS = 0.03;
const FADE_SECONDS = 0.01;

const CROSSOVER_HZ = 8000;
// Three filters with these Q values make a sixth-order Butterworth filter
const STEEP_Q = [0.518, 0.707, 1.932];
const MID_LOW_HZ = 4000;
const MID_HIGH_HZ = 6500;
const BAND_FRAME_SECONDS = 0.005;
const BAND_SMOOTHING = 0.6;
const BAND_FLOOR = 1e-10;

class Biquad {
  constructor(type, frequency, q) {
    const w = (2 * Math.PI * frequency) / sampleRate;
    const cos = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const sign = type === 'highpass' ? 1 : -1;
    this.b0 = (1 + sign * cos) / 2 / a0;
    this.b1 = (-sign * (1 + sign * cos)) / a0;
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
    this.z1 = 0;
    this.z2 = 0;
  }

  process(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b0 * x - this.a2 * y;
    return y;
  }
}

const createMidBand = () => [
  new Biquad('highpass', MID_LOW_HZ, 0.707),
  // Steep, or a sharp S would count as noise because of its own part above 8 kHz
  ...STEEP_Q.map((q) => new Biquad('lowpass', MID_HIGH_HZ, q)),
];
const runFilters = (filters, sample) => filters.reduce((x, filter) => filter.process(x), sample);

/**
 * Returns the microphone above 8 kHz while the denoiser lets the band just below it through.
 * A key pressed while someone speaks loses that band, so its high part stays out as well.
 */
class HighBand {
  constructor(delayLength) {
    this.crossover = STEEP_Q.map((q) => new Biquad('highpass', CROSSOVER_HZ, q));
    this.cleanMid = createMidBand();
    this.rawMid = createMidBand();
    this.delay = new Float32Array(delayLength);
    this.delayIndex = 0;
    this.frameLength = Math.round(BAND_FRAME_SECONDS * sampleRate);
    // Gains of the latest frames, oldest first. The first one belongs to the delayed sample.
    this.gains = new Array(Math.round(delayLength / this.frameLength)).fill(0);
    this.sampleCount = 0;
    this.cleanSum = 0;
    this.rawSum = 0;
    this.cleanPower = 0;
    this.rawPower = 0;
    this.gain = 0;
    this.gainStep = 0;
  }

  endFrame() {
    this.cleanPower += BAND_SMOOTHING * (this.cleanSum / this.frameLength - this.cleanPower);
    this.rawPower += BAND_SMOOTHING * (this.rawSum / this.frameLength - this.rawPower);
    this.sampleCount = 0;
    this.cleanSum = 0;
    this.rawSum = 0;
    this.gains.shift();
    const kept = Math.min(1, this.cleanPower / (this.rawPower + BAND_FLOOR));
    // Squared: costs a sharp S 0.2 dB, but takes 3 dB more hiss out of the vowels
    this.gains.push(kept * kept);
    // The next frame is known already, so the band closes before a click and not after it
    const target = Math.min(this.gains[0], this.gains[1]);
    this.gainStep = (target - this.gain) / this.frameLength;
  }

  process(clean, raw) {
    const cleanMid = runFilters(this.cleanMid, clean);
    const rawMid = runFilters(this.rawMid, raw);
    this.cleanSum += cleanMid * cleanMid;
    this.rawSum += rawMid * rawMid;

    this.gain += this.gainStep;
    const delayed = this.delay[this.delayIndex] * this.gain;
    this.delay[this.delayIndex] = runFilters(this.crossover, raw);
    this.delayIndex = (this.delayIndex + 1) % this.delay.length;
    if (++this.sampleCount === this.frameLength) this.endFrame();
    return delayed;
  }
}

class SpeechGateProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.frameLength = Math.round(FRAME_SECONDS * sampleRate);
    this.delay = new Float32Array(Math.round(LOOKAHEAD_SECONDS * sampleRate));
    this.delayIndex = 0;
    this.highBand = options?.processorOptions?.restoreHighBand
      ? new HighBand(this.delay.length)
      : null;
    this.smoothing = 1 - Math.exp(-1 / SMOOTHING_FRAMES);
    this.fadeStep = 1 / (FADE_SECONDS * sampleRate);
    this.cleanSum = 0;
    this.rawSum = 0;
    this.sampleCount = 0;
    this.cleanPower = 0;
    this.rawPower = 0;
    this.speechFrames = 0;
    this.quietFrames = 0;
    this.isOpen = false;
    this.gain = 0;
  }

  endFrame() {
    this.cleanPower += this.smoothing * (this.cleanSum / this.frameLength - this.cleanPower);
    this.rawPower += this.smoothing * (this.rawSum / this.frameLength - this.rawPower);
    this.cleanSum = 0;
    this.rawSum = 0;
    this.sampleCount = 0;

    const isAudible = this.cleanPower > MIN_POWER;
    const isSpeech = isAudible && this.cleanPower > this.rawPower * OPEN_RATIO;
    const isNoise = !isAudible || this.cleanPower < this.rawPower * CLOSE_RATIO;
    this.speechFrames = isSpeech ? this.speechFrames + 1 : 0;
    this.quietFrames = isNoise ? this.quietFrames + 1 : 0;
    if (this.speechFrames >= FRAMES_TO_OPEN) this.isOpen = true;
    if (this.quietFrames > HOLD_FRAMES) this.isOpen = false;
  }

  process(inputs, outputs) {
    const clean = inputs[0][0];
    const raw = inputs[1][0];
    const output = outputs[0];
    for (let i = 0; i < output[0].length; i++) {
      const sample = clean ? clean[i] : 0;
      const rawSample = raw ? raw[i] : 0;
      this.cleanSum += sample * sample;
      this.rawSum += rawSample * rawSample;
      if (++this.sampleCount === this.frameLength) this.endFrame();

      const step = this.isOpen ? this.fadeStep : -this.fadeStep;
      this.gain = Math.min(1, Math.max(0, this.gain + step));
      const high = this.highBand ? this.highBand.process(sample, rawSample) : 0;
      const delayed = (this.delay[this.delayIndex] + high) * this.gain;
      this.delay[this.delayIndex] = sample;
      this.delayIndex = (this.delayIndex + 1) % this.delay.length;
      for (const channel of output) channel[i] = delayed;
    }
    return true;
  }
}

registerProcessor('echo-speech-gate', SpeechGateProcessor);

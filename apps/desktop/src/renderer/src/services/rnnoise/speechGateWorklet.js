/* global AudioWorkletProcessor, registerProcessor, sampleRate */
// Silences what the neural denoiser leaves behind between sentences, such as key clicks.
//
// Input 0 is the denoised microphone, input 1 the same signal before denoising (time-aligned).
// The denoiser passes speech almost unchanged but removes most of a key click, so the ratio of
// the two levels tells them apart. Unlike a loudness threshold, this also works for quiet voices.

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

class SpeechGateProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameLength = Math.round(FRAME_SECONDS * sampleRate);
    this.delay = new Float32Array(Math.round(LOOKAHEAD_SECONDS * sampleRate));
    this.delayIndex = 0;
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
      const delayed = this.delay[this.delayIndex] * this.gain;
      this.delay[this.delayIndex] = sample;
      this.delayIndex = (this.delayIndex + 1) % this.delay.length;
      for (const channel of output) channel[i] = delayed;
    }
    return true;
  }
}

registerProcessor('echo-speech-gate', SpeechGateProcessor);

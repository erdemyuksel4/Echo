import { useSoundEffectStore, type SoundEffect } from '../stores/useSoundEffectStore';
import { localStore } from './localDb';
import { soundService } from './sound';
import { atVoiceLevel, cutVoiceSound, readAudioFile, stopLocally } from './voiceSounds';
import { webrtcService } from './webrtc';

/** Effects stay on this computer. The others hear them over our own voice connection. */

export const EFFECT_MAX_SECONDS = 30;
export const EFFECT_MAX_LEVEL = 1.5;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const NAME_MAX_LENGTH = 40;
const LEVEL_KEY = 'echo_effect_level';

interface StoredEffect extends SoundEffect {
  samples: Float32Array<ArrayBuffer>;
}

const run = localStore('echo-effects', 'effects', 'id');

export async function loadEffects(): Promise<void> {
  const stored = await run<StoredEffect[]>('readonly', (store) => store.getAll());
  const effects = stored
    .sort((a, b) => a.addedAt - b.addedAt)
    .map(({ id, name, addedAt }) => ({ id, name, addedAt }));
  useSoundEffectStore.setState({ effects });
}

const cleanName = (name: string): string => name.trim().slice(0, NAME_MAX_LENGTH);

/** Adds audio files and returns the names of those that could not be read. */
export async function addEffects(files: File[]): Promise<string[]> {
  const failed: string[] = [];
  for (const [index, file] of files.entries()) {
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('File is too large');
      const audio = await readAudioFile(file);
      const samples = await cutVoiceSound(audio, 0, EFFECT_MAX_SECONDS, EFFECT_MAX_SECONDS);
      const effect: StoredEffect = {
        id: crypto.randomUUID(),
        name: cleanName(file.name.replace(/\.[^.]+$/, '')) || 'Efekt',
        addedAt: Date.now() + index,
        samples,
      };
      await run('readwrite', (store) => store.put(effect));
    } catch (err) {
      console.warn('Sound effect could not be added:', err);
      failed.push(file.name);
    }
  }
  await loadEffects();
  return failed;
}

const read = (id: string): Promise<StoredEffect | undefined> =>
  run<StoredEffect | undefined>('readonly', (store) => store.get(id));

export async function renameEffect(id: string, name: string): Promise<void> {
  const effect = await read(id);
  if (!effect || !cleanName(name)) return;
  await run('readwrite', (store) => store.put({ ...effect, name: cleanName(name) }));
  await loadEffects();
}

export async function deleteEffect(id: string): Promise<void> {
  if (useSoundEffectStore.getState().playingId === id) stopEffect();
  await run('readwrite', (store) => store.delete(id));
  await loadEffects();
}

/** How loud the others hear the effects; 1 is as loud as somebody talking. */
export function getEffectLevel(): number {
  const level = Number(localStorage.getItem(LEVEL_KEY) ?? 1);
  return level >= 0 && level <= EFFECT_MAX_LEVEL ? level : 1;
}

export const setEffectLevel = (level: number): void =>
  localStorage.setItem(LEVEL_KEY, String(level));

let plays = 0;

export function stopEffect(): void {
  plays++;
  webrtcService.stopEffect();
  stopLocally();
  useSoundEffectStore.setState({ playingId: null });
}

/** Plays an effect for everybody in the voice channel. Only one plays at a time. */
export async function playEffect(id: string): Promise<void> {
  const play = ++plays;
  const effect = await read(id);
  if (!effect || play !== plays) return;
  const samples = atVoiceLevel(effect.samples, getEffectLevel());
  useSoundEffectStore.setState({ playingId: id });
  const sent = webrtcService.playEffect(samples);
  soundService.playVoiceSound(samples, 'effects');
  const length = new Promise((resolve) => setTimeout(resolve, effectMs(samples)));
  await Promise.all([sent, length]);
  if (play === plays) useSoundEffectStore.setState({ playingId: null });
}

const effectMs = (samples: Float32Array): number => (samples.length / 24_000) * 1000;

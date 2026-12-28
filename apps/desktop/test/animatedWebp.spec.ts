import { expect, it } from 'vitest';
import { GroupPhotoSchema } from '@echo/shared';
import { joinWebpFrames, thinFrames } from '../src/renderer/src/services/animatedWebp';

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));
const read = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to));

/** A file with an odd sized picture and a chunk that does not belong into a frame. */
const still = new Uint8Array([
  ...ascii('RIFF'),
  ...[24, 0, 0, 0],
  ...ascii('WEBPEXIF'),
  ...[2, 0, 0, 0, 9, 9],
  ...ascii('VP8 '),
  ...[3, 0, 0, 0, 1, 2, 3, 0],
]);

it('writes a repeating WebP with only the pictures in it', () => {
  const webp = joinWebpFrames(
    [
      { webp: still, durationMs: 80 },
      { webp: still, durationMs: 300 },
    ],
    128,
    96,
  );
  expect(read(webp, 0, 4) + read(webp, 8, 16)).toBe('RIFFWEBPVP8X');
  const view = new DataView(webp.buffer);
  expect(view.getUint32(4, true)).toBe(webp.length - 8);
  expect([webp[24], webp[27]]).toEqual([127, 95]);
  const frame = 12 + 18 + 14;
  expect(read(webp, frame, frame + 4)).toBe('ANMF');
  expect(view.getUint32(frame + 4, true)).toBe(16 + 12);
  expect(read(webp, frame + 24, frame + 28)).toBe('VP8 ');
  expect(view.getUint16(frame + 36 + 20, true)).toBe(300);
  expect(webp.length).toBe(frame + 2 * 36);
});

it('is accepted as a group photo, also by versions that knew no GIFs', () => {
  const image = Buffer.from(joinWebpFrames([{ webp: still, durationMs: 80 }], 9, 9)).toString(
    'base64',
  );
  const photo = { groupId: 'g', image, updatedAt: 1, pubkey: 'a'.repeat(64), sig: 'b'.repeat(128) };
  expect(GroupPhotoSchema.safeParse(photo).success).toBe(true);
});

it('keeps the speed when it leaves out frames', () => {
  const frames = Array.from({ length: 10 }, (_, id) => ({ id, durationMs: 50 }));
  const kept = thinFrames(frames, 4);
  expect(kept.map((f) => f.id)).toEqual([0, 2, 5, 7]);
  expect(kept.reduce((sum, f) => sum + f.durationMs, 0)).toBe(500);
  expect(thinFrames(frames, 10)).toBe(frames);
});

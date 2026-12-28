import { joinWebpFrames, thinFrames, type WebpFrame } from './animatedWebp';
import { drawCropped } from './imageCrop';

/** Longer animations are cut, because the few frames that fit would only stutter. */
const MAX_LENGTH_MS = 4000;
const DEFAULT_FRAME_MS = 100;
const ANIMATED_TYPES = ['image/gif', 'image/webp'];

/** From the best looking to the smallest. */
const ATTEMPTS = [
  { frames: 48, size: 128, quality: 0.7 },
  { frames: 40, size: 128, quality: 0.5 },
  { frames: 32, size: 128, quality: 0.35 },
  { frames: 32, size: 96, quality: 0.35 },
  { frames: 24, size: 96, quality: 0.2 },
  { frames: 16, size: 64, quality: 0.2 },
];

interface Frame {
  canvas: OffscreenCanvas;
  durationMs: number;
}

async function readFrames(file: Blob, size: number): Promise<Frame[]> {
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
  try {
    await Promise.all([decoder.tracks.ready, decoder.completed]);
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    const frames: Frame[] = [];
    let length = 0;
    for (let frameIndex = 0; frameIndex < count && length < MAX_LENGTH_MS; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      const durationMs = image.duration ? image.duration / 1000 : DEFAULT_FRAME_MS;
      const picture = { source: image, width: image.displayWidth, height: image.displayHeight };
      frames.push({ canvas: drawCropped(picture, size, size), durationMs });
      image.close();
      length += durationMs;
    }
    return frames;
  } finally {
    decoder.close();
  }
}

async function encode({ canvas, durationMs }: Frame, size: number, quality: number) {
  const picture = { source: canvas, width: canvas.width, height: canvas.height };
  const blob = await drawCropped(picture, size, size).convertToBlob({
    type: 'image/webp',
    quality,
  });
  return { webp: new Uint8Array(await blob.arrayBuffer()), durationMs } satisfies WebpFrame;
}

/** A small moving square from a GIF, or null when the picture does not move. */
export async function cropToAnimatedWebp(
  file: Blob,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!ANIMATED_TYPES.includes(file.type)) return null;
  const frames = await readFrames(file, ATTEMPTS[0]!.size);
  if (frames.length < 2) return null;
  for (const { frames: maxCount, size, quality } of ATTEMPTS) {
    const kept = thinFrames(frames, maxCount);
    const encoded = await Promise.all(kept.map((frame) => encode(frame, size, quality)));
    const webp = joinWebpFrames(encoded, size, size);
    if (webp.length <= maxBytes) return webp;
  }
  throw new Error('Animation is too large');
}

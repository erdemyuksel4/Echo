export interface WebpFrame {
  /** A complete WebP file with a single picture. */
  webp: Uint8Array;
  durationMs: number;
}

const HEADER_BYTES = 12;
const PICTURE_CHUNKS = new Set(['ALPH', 'VP8 ', 'VP8L']);
const HAS_ANIMATION = 0x02;
const HAS_ALPHA = 0x10;
/** Each frame replaces the one before, also where it is transparent. */
const DO_NOT_BLEND = 0x02;

const tag = (name: string): number[] => Array.from(name, (letter) => letter.charCodeAt(0));

const littleEndian = (value: number, bytes: number): number[] =>
  Array.from({ length: bytes }, (_, i) => Math.floor(value / 256 ** i) % 256);

function join(parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

const chunk = (name: string, data: Uint8Array | number[]): Uint8Array =>
  join([tag(name), littleEndian(data.length, 4), data, data.length % 2 ? [0] : []]);

/** The picture itself, without the file around it. */
function pictureChunks(webp: Uint8Array): Uint8Array {
  const view = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
  const parts: Uint8Array[] = [];
  let offset = HEADER_BYTES;
  while (offset + 8 <= webp.length) {
    const name = String.fromCharCode(...webp.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size + (size % 2);
    if (PICTURE_CHUNKS.has(name)) parts.push(webp.subarray(offset, end));
    offset = end;
  }
  return join(parts);
}

/** Puts pictures of the same size into one WebP that repeats forever. */
export function joinWebpFrames(
  frames: WebpFrame[],
  width: number,
  height: number,
): Uint8Array<ArrayBuffer> {
  const size = [...littleEndian(width - 1, 3), ...littleEndian(height - 1, 3)];
  const body = join([
    tag('WEBP'),
    chunk('VP8X', [HAS_ANIMATION | HAS_ALPHA, 0, 0, 0, ...size]),
    chunk('ANIM', [0, 0, 0, 0, 0, 0]),
    ...frames.map(({ webp, durationMs }) =>
      chunk(
        'ANMF',
        join([
          [0, 0, 0, 0, 0, 0, ...size, ...littleEndian(Math.round(durationMs), 3), DO_NOT_BLEND],
          pictureChunks(webp),
        ]),
      ),
    ),
  ]);
  return join([tag('RIFF'), littleEndian(body.length, 4), body]);
}

/** Leaves out frames evenly; those that stay are shown longer, so the speed is the same. */
export function thinFrames<T extends { durationMs: number }>(frames: T[], maxCount: number): T[] {
  if (frames.length <= maxCount) return frames;
  const start = (i: number): number => Math.floor((i * frames.length) / maxCount);
  return Array.from({ length: maxCount }, (_, i) => {
    const group = frames.slice(start(i), start(i + 1));
    return { ...group[0]!, durationMs: group.reduce((sum, f) => sum + f.durationMs, 0) };
  });
}

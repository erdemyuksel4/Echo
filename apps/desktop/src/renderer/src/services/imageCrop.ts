interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** Draws the middle of a picture in the given shape. */
export function drawCropped(picture: Picture, width: number, height: number): OffscreenCanvas {
  const scale = Math.min(picture.width / width, picture.height / height);
  const [cutWidth, cutHeight] = [width * scale, height * scale];
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    picture.source,
    (picture.width - cutWidth) / 2,
    (picture.height - cutHeight) / 2,
    cutWidth,
    cutHeight,
    0,
    0,
    width,
    height,
  );
  return canvas;
}

/** Crops the middle of a picture to the given shape and stores it as WebP within a size limit. */
export async function cropToWebp(
  file: Blob,
  width: number,
  height: number,
  maxBytes: number,
): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const picture = { source: bitmap, width: bitmap.width, height: bitmap.height };
  const canvas = drawCropped(picture, width, height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
    if (blob.size <= maxBytes) return blob;
  }
  throw new Error('Picture is too large');
}

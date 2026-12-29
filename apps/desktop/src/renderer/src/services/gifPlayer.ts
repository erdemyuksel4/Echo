import { drawCropped } from './imageCrop';

/** Enough for the largest picture of a person, also on a sharp screen. */
export const GIF_SIZE = 192;
const DEFAULT_FRAME_MS = 100;
/** Browsers show frames without a proper length this long as well. */
const SHORTEST_FRAME_MS = 20;

export interface GifViewer {
  setPlaying: (isPlaying: boolean) => void;
  stop: () => void;
}

/** Plays one GIF in several places. It goes on where it paused, unlike a GIF in an <img>. */
class GifPlayer {
  private readonly viewers = new Map<HTMLCanvasElement, boolean>();
  private decoder: ImageDecoder | null = null;
  private frame: OffscreenCanvas | null = null;
  private index = 0;
  private isRunning = false;

  constructor(private readonly url: string) {}

  watch(canvas: HTMLCanvasElement): GifViewer {
    this.viewers.set(canvas, false);
    this.paint(canvas);
    return {
      setPlaying: (isPlaying) => {
        this.viewers.set(canvas, isPlaying);
        if (isPlaying) void this.run();
      },
      stop: () => {
        this.viewers.delete(canvas);
        this.rest();
      },
    };
  }

  private paint(canvas: HTMLCanvasElement): void {
    if (!this.frame) return;
    const context = canvas.getContext('2d');
    context?.clearRect(0, 0, GIF_SIZE, GIF_SIZE);
    context?.drawImage(this.frame, 0, 0);
  }

  private isWatched(): boolean {
    return [...this.viewers.values()].includes(true);
  }

  /** The place in the GIF is kept, but not the memory for its pictures. */
  private rest(): void {
    if (this.isRunning || this.viewers.size > 0) return;
    this.decoder?.close();
    this.decoder = null;
  }

  private async open(): Promise<ImageDecoder> {
    const data = await (await fetch(this.url)).arrayBuffer();
    const decoder = new ImageDecoder({ data, type: 'image/gif' });
    await Promise.all([decoder.tracks.ready, decoder.completed]);
    return decoder;
  }

  private async run(): Promise<void> {
    if (this.isRunning) return;
    this.isRunning = true;
    try {
      this.decoder ??= await this.open();
      const count = this.decoder.tracks.selectedTrack?.frameCount ?? 1;
      while (this.isWatched()) {
        const { image } = await this.decoder.decode({ frameIndex: this.index });
        const length = image.duration ? image.duration / 1000 : 0;
        const picture = { source: image, width: image.displayWidth, height: image.displayHeight };
        this.frame = drawCropped(picture, GIF_SIZE, GIF_SIZE);
        image.close();
        for (const [canvas, isPlaying] of this.viewers) if (isPlaying) this.paint(canvas);
        this.index = (this.index + 1) % count;
        const wait = length < SHORTEST_FRAME_MS ? DEFAULT_FRAME_MS : length;
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    } catch (error) {
      // The picture that does not move stays visible.
      console.warn('[gif] cannot be played', error);
    } finally {
      this.isRunning = false;
      this.rest();
    }
  }
}

const players = new Map<string, GifPlayer>();

export function watchGif(url: string, canvas: HTMLCanvasElement): GifViewer {
  const player = players.get(url) ?? new GifPlayer(url);
  players.set(url, player);
  return player.watch(canvas);
}

export const forgetGif = (url: string): void => void players.delete(url);

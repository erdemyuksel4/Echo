import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { open, rename, rm, stat, statfs, writeFile, type FileHandle } from 'node:fs/promises';
import { join, parse } from 'node:path';
import {
  downloadKey,
  FILE_PIECE_BYTES,
  pieceCount,
  pieceLength,
  safeFileName,
  StoredDownloadsSchema,
  type Download,
  type FileRequest,
  type StoredDownload,
} from '@echo/shared';
import { writeFileSafely } from './safeFile';

/** Progress is written down this often; after a crash at most this much is fetched again. */
const SAVE_GAP_MS = 2000;
/** Left free, so that a download never fills the disk completely. */
const SPARE_BYTES = 500 * 1024 * 1024;

const publicPart = ({ path: _path, ...download }: StoredDownload): Download => download;

/**
 * Files on their way to us. Each has exactly one unfinished `.echo-part` file, which is continued
 * after every interruption and removed when the download is cancelled.
 */
export class FileDownloads {
  private readonly downloads: Map<string, StoredDownload>;
  private readonly handles = new Map<string, FileHandle>();
  /** Work on one file runs one step after another. */
  private readonly queues = new Map<string, Promise<unknown>>();
  private savedAt = 0;

  constructor(
    private readonly storePath: string,
    private readonly folder: () => string,
    private readonly markAsForeign: (path: string) => Promise<void> = async () => undefined,
  ) {
    this.downloads = new Map(this.read().map((d) => [downloadKey(d), d]));
  }

  list(): Download[] {
    return [...this.downloads.values()].map(publicPart);
  }

  pathOf(key: string): string | null {
    const download = this.downloads.get(key);
    return download?.isDone && existsSync(download.path) ? download.path : null;
  }

  /** Starts a download, or continues the one there is. */
  start(request: FileRequest): Promise<Download | 'noSpace'> {
    const key = downloadKey(request);
    return this.inOrder(key, async () => {
      const known = this.downloads.get(key);
      if (known && (await this.isUsable(known))) {
        // Pressed again while it is running: nothing to write down.
        if (!known.isPaused) return publicPart(known);
        return this.change(key, { isPaused: false }) ?? publicPart(known);
      }
      const folder = this.folder();
      mkdirSync(folder, { recursive: true });
      const { bavail, bsize } = await statfs(folder);
      if (bavail * bsize < request.size + SPARE_BYTES) return 'noSpace';
      const name = `${safeFileName(request.name)}.${request.id.slice(0, 8)}.echo-part`;
      const download: StoredDownload = {
        ...request,
        stored: 0,
        isPaused: false,
        isDone: false,
        changedAt: Date.now(),
        path: join(folder, name),
      };
      await writeFile(download.path, '');
      this.downloads.set(key, download);
      this.save();
      return publicPart(download);
    });
  }

  /** Stores the next piece. Null when it is damaged, not the next one, or no longer wanted. */
  write(key: string, index: number, bytes: Uint8Array, hash: string): Promise<Download | null> {
    return this.inOrder(key, async () => {
      const download = this.downloads.get(key);
      if (!download || download.isDone || download.isPaused || index !== download.stored) {
        return null;
      }
      if (bytes.length !== pieceLength(download.size, index)) return null;
      if (createHash('sha256').update(bytes).digest('hex') !== hash) return null;
      const file = this.handles.get(key) ?? (await open(download.path, 'r+'));
      this.handles.set(key, file);
      await file.write(bytes, 0, bytes.length, index * FILE_PIECE_BYTES);
      if (index + 1 === pieceCount(download.size)) return this.finish(key, download);
      const next = { ...download, stored: index + 1, changedAt: Date.now() };
      this.downloads.set(key, next);
      if (Date.now() - this.savedAt >= SAVE_GAP_MS) {
        // What is written down as stored must really be on the disk.
        await file.sync();
        this.save();
      }
      return publicPart(next);
    });
  }

  pause(key: string): Promise<Download | null> {
    return this.inOrder(key, async () => {
      await this.close(key);
      return this.change(key, { isPaused: true });
    });
  }

  /** Nothing moves right now, so the file is not kept open. */
  rest(key: string): Promise<void> {
    return this.inOrder(key, async () => {
      if (!this.handles.has(key)) return;
      await this.close(key);
      this.save();
    });
  }

  /** Forgets a download. An unfinished file is deleted, a finished one belongs to the person. */
  cancel(key: string): Promise<void> {
    return this.inOrder(key, async () => {
      const download = this.downloads.get(key);
      if (!download) return;
      await this.close(key);
      this.downloads.delete(key);
      this.save();
      if (!download.isDone) await rm(download.path, { force: true });
    });
  }

  private async finish(key: string, download: StoredDownload): Promise<Download> {
    await this.close(key);
    const { size } = await stat(download.path);
    if (size !== download.size) throw new Error('The finished file has the wrong size');
    await this.markAsForeign(download.path).catch(() => undefined);
    const { name, ext } = parse(safeFileName(download.name));
    const folder = parse(download.path).dir;
    let path = join(folder, `${name}${ext}`);
    for (let i = 1; existsSync(path); i++) path = join(folder, `${name} (${i})${ext}`);
    await rename(download.path, path);
    const done = {
      ...download,
      path,
      stored: pieceCount(download.size),
      isDone: true,
      changedAt: Date.now(),
    };
    this.downloads.set(key, done);
    this.save();
    return publicPart(done);
  }

  /** The person may have deleted the file; then it is fetched again from the start. */
  private async isUsable({ path, stored, size, isDone }: StoredDownload): Promise<boolean> {
    const info = await stat(path).catch(() => null);
    if (!info) return false;
    return info.size >= (isDone ? size : stored * FILE_PIECE_BYTES);
  }

  private change(key: string, change: Partial<StoredDownload>): Download | null {
    const download = this.downloads.get(key);
    if (!download) return null;
    const next = { ...download, ...change };
    this.downloads.set(key, next);
    this.save();
    return publicPart(next);
  }

  private async close(key: string): Promise<void> {
    const file = this.handles.get(key);
    this.handles.delete(key);
    if (!file) return;
    await file.sync();
    await file.close();
  }

  private inOrder<T>(key: string, work: () => Promise<T>): Promise<T> {
    const result = (this.queues.get(key) ?? Promise.resolve()).then(work, work);
    const settled = result.catch(() => undefined);
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return result;
  }

  private read(): StoredDownload[] {
    try {
      return StoredDownloadsSchema.parse(JSON.parse(readFileSync(this.storePath, 'utf8')));
    } catch {
      return [];
    }
  }

  private save(): void {
    this.savedAt = Date.now();
    writeFileSafely(this.storePath, JSON.stringify([...this.downloads.values()]));
  }
}

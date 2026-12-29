import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  FILE_PIECE_BYTES,
  pieceLength,
  StoredSharesSchema,
  type FileGrant,
  type SharedFile,
  type StoredShare,
} from '@echo/shared';
import { writeFileSafely } from './safeFile';

/** `gone`: the file is not there or no longer shared. `changed`: it is not the same file. */
export type PieceResult = { bytes: Uint8Array; hash: string } | 'gone' | 'changed';

const publicPart = ({ path: _path, modifiedAt: _modifiedAt, ...share }: StoredShare): SharedFile =>
  share;

/** The files we offer to others, kept across restarts. Only this process knows where they are. */
export class FileShares {
  private readonly shares: Map<string, StoredShare>;

  constructor(private readonly storePath: string) {
    this.shares = new Map(this.read().map((share) => [share.id, share]));
  }

  list(): SharedFile[] {
    return [...this.shares.values()].map(publicPart);
  }

  async add(path: string, groupId: string): Promise<SharedFile | null> {
    const info = await stat(path).catch(() => null);
    if (!info?.isFile() || info.size === 0) return null;
    const share: StoredShare = {
      id: randomBytes(16).toString('hex'),
      groupId,
      name: basename(path).slice(0, 255),
      size: info.size,
      sharedAt: Date.now(),
      grants: {},
      path,
      modifiedAt: info.mtimeMs,
    };
    this.shares.set(share.id, share);
    this.save();
    return publicPart(share);
  }

  setGrant(id: string, userId: string, grant: FileGrant): void {
    const share = this.shares.get(id);
    if (!share) return;
    this.shares.set(id, { ...share, grants: { ...share.grants, [userId]: grant } });
    this.save();
  }

  remove(id: string): void {
    if (this.shares.delete(id)) this.save();
  }

  async readPiece(id: string, index: number): Promise<PieceResult> {
    const share = this.shares.get(id);
    if (!share) return 'gone';
    const length = pieceLength(share.size, index);
    const file = await open(share.path, 'r').catch(() => null);
    if (!file) return 'gone';
    try {
      const { size, mtimeMs } = await file.stat();
      if (size !== share.size || mtimeMs !== share.modifiedAt) return 'changed';
      const bytes = new Uint8Array(length);
      let filled = 0;
      while (filled < length) {
        const position = index * FILE_PIECE_BYTES + filled;
        const { bytesRead } = await file.read(bytes, filled, length - filled, position);
        if (bytesRead === 0) return 'changed';
        filled += bytesRead;
      }
      return { bytes, hash: createHash('sha256').update(bytes).digest('hex') };
    } finally {
      await file.close();
    }
  }

  private read(): StoredShare[] {
    try {
      return StoredSharesSchema.parse(JSON.parse(readFileSync(this.storePath, 'utf8')));
    } catch {
      return [];
    }
  }

  private save(): void {
    writeFileSafely(this.storePath, JSON.stringify([...this.shares.values()]));
  }
}

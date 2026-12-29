import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { downloadKey, FILE_PIECE_BYTES } from '@echo/shared';
import { FileDownloads } from '../src/main/fileDownloads';
import { FileShares } from '../src/main/fileShares';

let dir = '';
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'echo-files-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const content = randomBytes(FILE_PIECE_BYTES * 2 + 1234);
const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const request = {
  id: 'a'.repeat(32),
  peerId: 'owner',
  groupId: 'group',
  name: '..\\film.mkv',
  size: content.length,
};
const key = downloadKey(request);
const piece = (index: number): Uint8Array =>
  new Uint8Array(content.subarray(index * FILE_PIECE_BYTES, (index + 1) * FILE_PIECE_BYTES));
const folder = (): string => join(dir, 'in');
const open = (): FileDownloads => new FileDownloads(join(dir, 'state.json'), folder);
const put = (files: FileDownloads, index: number) =>
  files.write(key, index, piece(index), hashOf(piece(index)));

describe('receiving files', () => {
  it('goes on after a restart and gives the file its name', async () => {
    const first = open();
    await first.start(request);
    await put(first, 0);
    await first.rest(key);

    const second = open();
    expect(await second.start(request)).toMatchObject({ stored: 1, isDone: false });
    await put(second, 1);
    expect(await put(second, 2)).toMatchObject({ isDone: true });
    expect(readdirSync(folder())).toEqual(['film.mkv']);
    expect(readFileSync(join(folder(), 'film.mkv')).equals(content)).toBe(true);
  });

  it('has one unfinished file however often it is started', async () => {
    const files = open();
    await Promise.all(Array.from({ length: 50 }, () => files.start(request)));
    await put(files, 0);
    await files.pause(key);
    expect(await files.start(request)).toMatchObject({ stored: 1, isPaused: false });
    expect(readdirSync(folder())).toHaveLength(1);
    expect(files.list()).toHaveLength(1);
    await files.cancel(key);
    expect(readdirSync(folder())).toHaveLength(0);
    expect(open().list()).toHaveLength(0);
  });

  it('refuses damaged, wrong and unwanted pieces', async () => {
    const files = open();
    expect(await put(files, 0)).toBeNull();
    await files.start(request);
    expect(await files.write(key, 0, piece(1), hashOf(piece(0)))).toBeNull();
    expect(await put(files, 1)).toBeNull();
    expect(await files.write(key, 0, piece(2), hashOf(piece(2)))).toBeNull();
    await files.pause(key);
    expect(await put(files, 0)).toBeNull();
  });

  it('never replaces a file and starts over when its part was deleted', async () => {
    const files = open();
    await files.start(request);
    await put(files, 0);
    await files.rest(key);
    for (const name of readdirSync(folder())) rmSync(join(folder(), name));
    expect(await files.start(request)).toMatchObject({ stored: 0 });
    writeFileSync(join(folder(), 'film.mkv'), 'mine');
    for (const index of [0, 1, 2]) await put(files, index);
    expect(readFileSync(join(folder(), 'film.mkv'), 'utf8')).toBe('mine');
    expect(existsSync(join(folder(), 'film (1).mkv'))).toBe(true);
  });

  it('refuses a file that does not fit on the disk', async () => {
    expect(await open().start({ ...request, size: 2 ** 52 })).toBe('noSpace');
  });
});

describe('sharing files', () => {
  it('reads pieces, also after a restart, until the file changes', async () => {
    const path = join(dir, 'source.bin');
    writeFileSync(path, content);
    const store = join(dir, 'shares.json');
    const share = await new FileShares(store).add(path, 'group');
    expect(share).toMatchObject({ name: 'source.bin', size: content.length, grants: {} });
    expect(JSON.stringify(share)).not.toContain('echo-files-');
    const again = new FileShares(store);
    expect(await again.readPiece(share!.id, 2)).toEqual({
      bytes: piece(2),
      hash: hashOf(piece(2)),
    });
    writeFileSync(path, randomBytes(content.length + 1));
    expect(await again.readPiece(share!.id, 0)).toBe('changed');
    rmSync(path);
    expect(await again.readPiece(share!.id, 0)).toBe('gone');
    again.remove(share!.id);
    expect(new FileShares(store).list()).toHaveLength(0);
  });

  it('shares only real files', async () => {
    const shares = new FileShares(join(dir, 'shares.json'));
    expect(await shares.add(dir, 'group')).toBeNull();
    expect(await shares.add(join(dir, 'missing'), 'group')).toBeNull();
  });
});

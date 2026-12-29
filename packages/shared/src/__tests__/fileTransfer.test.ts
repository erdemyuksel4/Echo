import { describe, expect, it } from 'vitest';
import {
  FILE_PIECE_BYTES,
  FileSignalSchema,
  pieceCount,
  pieceLength,
  safeFileName,
} from '../fileTransfer';

describe('file transfer', () => {
  it('cuts a file into pieces that add up', () => {
    for (const size of [1, FILE_PIECE_BYTES, FILE_PIECE_BYTES + 1, 10 * 1024 ** 3]) {
      const count = pieceCount(size);
      expect((count - 1) * FILE_PIECE_BYTES + pieceLength(size, count - 1)).toBe(size);
      expect(pieceLength(size, count)).toBe(0);
    }
  });

  it('never lets a name leave the folder or hide its ending', () => {
    expect(safeFileName('..\\..\\Startup\\x.exe')).toBe('x.exe');
    expect(safeFileName('/etc/passwd')).toBe('passwd');
    expect(safeFileName('a:b*.txt')).toBe('a_b_.txt');
    expect(safeFileName('foto\u202egpj.exe')).toBe('foto_gpj.exe');
    expect(safeFileName('NUL.txt')).toBe('_NUL.txt');
    expect(safeFileName('...')).toBe('dosya');
    expect(safeFileName('x.exe. .')).toBe('x.exe');
    const long = safeFileName(`${'a'.repeat(250)}.mkv`);
    expect(long).toHaveLength(150);
    expect(long.endsWith('.mkv')).toBe(true);
  });

  it('accepts only its own signals', () => {
    const id = 'a'.repeat(32);
    expect(FileSignalSchema.safeParse({ type: 'file-ask', id }).success).toBe(true);
    expect(FileSignalSchema.safeParse({ type: 'file-ask', id: '../x' }).success).toBe(false);
    expect(FileSignalSchema.safeParse({ type: 'request-file', offerId: 'x' }).success).toBe(false);
  });
});

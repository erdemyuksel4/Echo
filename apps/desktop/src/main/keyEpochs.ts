import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { KeyEpochsSchema } from '@echo/shared';

/**
 * The highest key number seen of each group, kept across restarts. Without it the server could
 * hold back the newest key, so that we write with one that somebody who has left still knows.
 */
export class KeyEpochs {
  private epochs: Record<string, number> | null = null;

  constructor(private readonly file: () => string) {}

  highest(name: string): number {
    return this.load()[name] ?? 0;
  }

  raise(name: string, epoch: number): void {
    if (epoch <= this.highest(name)) return;
    this.epochs = { ...this.load(), [name]: epoch };
    try {
      const path = this.file();
      writeFileSync(`${path}.tmp`, JSON.stringify(this.epochs));
      renameSync(`${path}.tmp`, path);
    } catch (err) {
      console.warn('[Echo Keys] The key numbers could not be saved:', err);
    }
  }

  private load(): Record<string, number> {
    this.epochs ??= this.read();
    return this.epochs;
  }

  private read(): Record<string, number> {
    try {
      return KeyEpochsSchema.parse(JSON.parse(readFileSync(this.file(), 'utf8')));
    } catch {
      return {};
    }
  }
}

import { closeSync, existsSync, fsyncSync, openSync, renameSync, writeSync } from 'fs';

/**
 * Replaces a file so that a crash or power cut leaves either the old or the new content,
 * never half of one.
 */
export function writeFileSafely(path: string, content: string): void {
  const temporary = `${path}.tmp`;
  const file = openSync(temporary, 'w');
  try {
    writeSync(file, content, null, 'utf8');
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
  renameSync(temporary, path);
}

/** Moves a file out of the way under a name that is still free. */
export function setAside(path: string, label: string, now = Date.now()): string | null {
  if (!existsSync(path)) return null;
  let target = `${path}.${label}-${now}`;
  for (let i = 1; existsSync(target); i++) target = `${path}.${label}-${now}-${i}`;
  renameSync(path, target);
  return target;
}

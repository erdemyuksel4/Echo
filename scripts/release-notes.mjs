// The notes people see once after an update. New work is written under "next".
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const releaseNotesPath = (rootDir) =>
  join(rootDir, 'apps/desktop/src/renderer/src/releaseNotes.json');

/** Gives the notes under "next" their version; null when nobody wrote any. */
export function stampNotes(releases, version) {
  const next = releases.find((r) => r.version === 'next');
  if (!next?.notes?.length) return null;
  return [{ ...next, version }, ...releases.filter((r) => r !== next)];
}

export const readNotes = (rootDir) => JSON.parse(readFileSync(releaseNotesPath(rootDir), 'utf8'));

export function writeNotes(rootDir, releases) {
  writeFileSync(releaseNotesPath(rootDir), JSON.stringify(releases, null, 2) + '\n', 'utf8');
}

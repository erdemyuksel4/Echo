import { compareVersions } from '@echo/shared';
import releaseNotes from '../releaseNotes.json';

export interface ReleaseNotes {
  version: string;
  notes: string[];
}

const SEEN_KEY = 'echo_seen_version';
const MAX_VERSIONS = 5;

/** What came after the version this device last showed, newest first. */
export function notesSince(
  seen: string | null,
  current: string,
  all: ReleaseNotes[] = releaseNotes,
): ReleaseNotes[] {
  // "next" is work that has no version yet.
  const released = all.filter(
    ({ version }) => /^\d/.test(version) && compareVersions(version, current) <= 0,
  );
  // Versions before this screen existed left no trace, so only the running one is explained.
  if (seen === null) return released.filter(({ version }) => version === current);
  return released
    .filter(({ version }) => compareVersions(version, seen) > 0)
    .slice(0, MAX_VERSIONS);
}

export function seenVersion(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function markVersionSeen(version: string): void {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // The notes then appear once more
  }
}

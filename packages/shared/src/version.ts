/** Negative when `a` is the older version. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((v) => v.split('.').map(Number)) as [number[], number[]];
  const index = left.findIndex((part, i) => part !== right[i]);
  return index === -1 ? 0 : left[index]! - (right[index] ?? 0);
}

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** Apps from before versions were sent, and anything that is no version, count as too old. */
export const isTooOld = (version: string | undefined, minimum: string | undefined): boolean =>
  minimum !== undefined &&
  VERSION.test(minimum) &&
  (!version || !VERSION.test(version) || compareVersions(version, minimum) < 0);

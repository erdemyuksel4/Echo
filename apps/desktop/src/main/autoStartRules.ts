/** No entry of this app yet. One that exists is on already, or was switched off by its owner. */
export function needsDefaultAutoStart(
  launchItems: readonly { path: string }[],
  execPath: string,
): boolean {
  const own = execPath.toLowerCase();
  return !launchItems.some(({ path }) => path.toLowerCase() === own);
}

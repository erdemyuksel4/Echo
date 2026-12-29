const SETTLE_MS = 150;
const timers = new WeakMap<Window, number>();

/**
 * While panels or windows change size, only the messages on screen follow at once; see index.css.
 * Wrapping hundreds of messages anew for every pixel made the edge lag behind the pointer.
 */
export function markResizing(host: Window): void {
  const { dataset } = host.document.documentElement;
  dataset.resizing = '';
  clearTimeout(timers.get(host));
  timers.set(
    host,
    window.setTimeout(() => delete dataset.resizing, SETTLE_MS),
  );
}

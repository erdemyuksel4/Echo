// Main-process entry used by voice-e2e.mjs: runs the real app without anything on screen,
// so the test never takes focus from whatever the user is doing.
import { BrowserWindow, Notification, Tray } from 'electron';

const noop = () => undefined;
for (const method of ['show', 'showInactive', 'focus', 'restore', 'moveTop', 'flashFrame']) {
  BrowserWindow.prototype[method] = noop;
}
Notification.prototype.show = noop;
Tray.prototype.displayBalloon = noop;

await import(`../apps/desktop/${process.env.ECHO_E2E_OUT ?? 'out-e2e'}/main/index.js`);

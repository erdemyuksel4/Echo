// Main-process entry used by voice-e2e.mjs: runs the real app without anything on screen,
// so the test never takes focus from whatever the user is doing.
import { app, BrowserWindow, Notification, Tray } from 'electron';

const noop = () => undefined;
for (const method of [
  'show',
  'showInactive',
  'focus',
  'restore',
  'minimize',
  'moveTop',
  'flashFrame',
]) {
  BrowserWindow.prototype[method] = noop;
}
Notification.prototype.show = noop;
Tray.prototype.displayBalloon = noop;

// A page that writes this to its console clicks the icon beside the clock.
let tray;
const { setToolTip } = Tray.prototype;
Tray.prototype.setToolTip = function (text) {
  tray = this;
  setToolTip.call(this, text);
};
// The page can read the number that would be on the taskbar button.
app.setBadgeCount = (count) => {
  for (const { webContents } of BrowserWindow.getAllWindows()) {
    void webContents.executeJavaScript(`window.__badge = ${Number(count)}`);
  }
  return true;
};

app.on('browser-window-created', (_, window) => {
  window.webContents.on('console-message', (_event, _level, message) => {
    if (message === '__E2E_TRAY_CLICK__') tray?.emit('click');
  });
});

await import(`../apps/desktop/${process.env.ECHO_E2E_OUT ?? 'out-e2e'}/main/index.js`);

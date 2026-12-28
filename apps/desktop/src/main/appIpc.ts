import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from 'electron';

type Sender = Pick<IpcMainEvent | IpcMainInvokeEvent, 'sender' | 'senderFrame'>;

let app: { contents: WebContents; url: string } | null = null;

/** Names the window whose page may call the main process. */
export function trustPage(contents: WebContents, url: string): void {
  app = { contents, url };
}

/** The same page, whatever comes after `#` or `?`. */
export function isAppPage(url: string): boolean {
  if (!app) return false;
  const withoutParts = (value: string): string => value.split(/[?#]/)[0]!.replace(/\/$/, '');
  return withoutParts(url) === withoutParts(app.url);
}

function isFromApp({ sender, senderFrame }: Sender): boolean {
  if (!app || sender !== app.contents || !senderFrame) return false;
  return senderFrame.parent === null && isAppPage(senderFrame.url);
}

/**
 * Like `ipcMain`, but only for Echo's own page. The detached panels are drawn by that page, so
 * their calls come from it too.
 */
export const appIpc = {
  handle<Args extends unknown[]>(
    channel: string,
    listener: (event: IpcMainInvokeEvent, ...args: Args) => unknown,
  ): void {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isFromApp(event)) throw new Error('This page may not use Echo');
      return listener(event, ...(args as Args));
    });
  },
  on<Args extends unknown[]>(
    channel: string,
    listener: (event: IpcMainEvent, ...args: Args) => void,
  ): void {
    ipcMain.on(channel, (event, ...args) => {
      if (isFromApp(event)) listener(event, ...(args as Args));
    });
  },
};

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, shell } from 'electron';
import { FileGrantSchema, FileIdSchema, FileRequestSchema } from '@echo/shared';
import { appIpc } from './appIpc';
import { FileDownloads } from './fileDownloads';
import { FileShares } from './fileShares';

/** Windows then warns before it runs the file, as with everything from the internet. */
async function markAsForeign(path: string): Promise<void> {
  if (process.platform !== 'win32') return;
  await writeFile(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
}

const downloadFolder = (): string =>
  // Tests must not leave anything in the person's own folder.
  (!app.isPackaged && process.env.ECHO_DOWNLOADS) || app.getPath('downloads');

/** Reading shared files and storing received ones. The page never learns or chooses a path. */
export function registerFileIpc(): void {
  const data = app.getPath('userData');
  const shares = new FileShares(join(data, 'shared-files.json'));
  const downloads = new FileDownloads(
    join(data, 'file-downloads.json'),
    downloadFolder,
    markAsForeign,
  );

  appIpc.handle('files:list', () => ({ shares: shares.list(), downloads: downloads.list() }));

  // The preload script takes the path from a file that the person has picked or dropped.
  appIpc.handle('files:share', (_, path: unknown, groupId: unknown) =>
    typeof path === 'string' && path !== '' && typeof groupId === 'string'
      ? shares.add(path, groupId)
      : null,
  );
  appIpc.handle('files:grant', (_, id: unknown, userId: unknown, grant: unknown) => {
    if (typeof userId !== 'string') return;
    shares.setGrant(FileIdSchema.parse(id), userId, FileGrantSchema.parse(grant));
  });
  appIpc.handle('files:unshare', (_, id: unknown) => shares.remove(FileIdSchema.parse(id)));
  appIpc.handle('files:read', (_, id: unknown, index: unknown) =>
    Number.isSafeInteger(index) && Number(index) >= 0
      ? shares.readPiece(FileIdSchema.parse(id), Number(index))
      : 'gone',
  );

  appIpc.handle('files:start', (_, request: unknown) =>
    downloads.start(FileRequestSchema.parse(request)),
  );
  appIpc.handle('files:write', (_, key: unknown, index: unknown, bytes: unknown, hash: unknown) =>
    bytes instanceof Uint8Array
      ? downloads.write(String(key), Number(index), bytes, String(hash))
      : null,
  );
  appIpc.handle('files:pause', (_, key: unknown) => downloads.pause(String(key)));
  appIpc.handle('files:rest', (_, key: unknown) => downloads.rest(String(key)));
  appIpc.handle('files:cancel', (_, key: unknown) => downloads.cancel(String(key)));
  appIpc.handle('files:show', (_, key: unknown): boolean => {
    const path = downloads.pathOf(String(key));
    if (path) shell.showItemInFolder(path);
    return path !== null;
  });
}

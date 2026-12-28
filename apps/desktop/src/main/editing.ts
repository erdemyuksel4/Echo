import { writeFile } from 'fs/promises';
import { basename, extname } from 'path';
import { BrowserWindow, clipboard, dialog, nativeImage } from 'electron';
import { appIpc } from './appIpc';

const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

const isImageData = (input: unknown): input is Uint8Array =>
  input instanceof Uint8Array && input.length > 0 && input.length <= MAX_IMAGE_BYTES;

/** What the app's own right-click menus need and a page may not do by itself. */
export function registerEditIpc(): void {
  // Acts on the window in front: a detached panel has its own web contents.
  appIpc.handle('edit:run', (_, command: unknown) => {
    const contents = BrowserWindow.getFocusedWindow()?.webContents;
    if (command === 'cut') contents?.cut();
    else if (command === 'copy') contents?.copy();
    else if (command === 'paste') contents?.paste();
    else if (command === 'selectAll') contents?.selectAll();
  });

  appIpc.handle('edit:copyImage', (_, png: unknown): boolean => {
    if (!isImageData(png)) return false;
    const image = nativeImage.createFromBuffer(Buffer.from(png));
    if (image.isEmpty()) return false;
    clipboard.writeImage(image);
    return true;
  });

  appIpc.handle('edit:saveImage', async (_, name: unknown, bytes: unknown): Promise<boolean> => {
    const parent = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
    if (!parent || typeof name !== 'string' || !isImageData(bytes)) return false;
    // The name comes from another person, so only its last part is used, as a suggestion.
    const defaultPath = basename(name).slice(0, 120) || 'gorsel.png';
    const extension = extname(defaultPath).slice(1).toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(extension)) return false;
    const { canceled, filePath } = await dialog.showSaveDialog(parent, {
      title: 'Görseli kaydet',
      defaultPath,
      filters: [{ name: 'Görsel', extensions: [extension] }],
    });
    if (canceled || !filePath) return false;
    await writeFile(filePath, bytes);
    return true;
  });
}

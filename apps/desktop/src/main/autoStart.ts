import { existsSync, writeFileSync } from 'fs';
import { join } from 'path';
import { app } from 'electron';
import { appIpc } from './appIpc';
import { needsDefaultAutoStart } from './autoStartRules';

/** Passed by the Windows login item so that starting with the system stays silent. */
export const HIDDEN_ARG = '--hidden';

function setAutoStart(openAtLogin: boolean): void {
  app.setLoginItemSettings({ openAtLogin, args: [HIDDEN_ARG] });
}

/** Login items created before the overlay existed lack the argument that keeps startup silent. */
function migrateLoginItem(): void {
  if (app.getLoginItemSettings().openAtLogin) setAutoStart(true);
}

/**
 * Echo starts with Windows until somebody turns that off. This is decided once per computer, so
 * that a later "off", here or in the Task Manager, is never undone.
 */
function startWithSystemByDefault(): void {
  const mark = join(app.getPath('userData'), 'auto-start-decided');
  if (existsSync(mark)) return;
  try {
    // First the mark: without it, every start would turn the setting on again.
    writeFileSync(mark, '');
  } catch (error) {
    console.error('[Echo Main] Could not note the startup default:', error);
    return;
  }
  const { launchItems } = app.getLoginItemSettings();
  if (needsDefaultAutoStart(launchItems, process.execPath)) setAutoStart(true);
}

/** `isMainProfile`: test profiles share the login item with the real one and leave it alone. */
export function initAutoStart(isMainProfile: boolean): void {
  appIpc.handle('desktop:getLoginItemSettings', () => {
    const settings = app.getLoginItemSettings({ args: [HIDDEN_ARG] });
    // An entry that was switched off in the Task Manager is still there.
    const isAllowed = process.platform !== 'win32' || settings.executableWillLaunchAtLogin;
    return { openAtLogin: settings.openAtLogin && isAllowed };
  });
  appIpc.handle('desktop:setLoginItemSettings', (_, { openAtLogin }: { openAtLogin: boolean }) => {
    setAutoStart(openAtLogin);
    return true;
  });
  if (process.platform !== 'win32' || !app.isPackaged || !isMainProfile) return;
  migrateLoginItem();
  startWithSystemByDefault();
}

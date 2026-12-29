import { usePanelWindowStore } from '../stores/usePanelWindowStore';

function isEditable(element: Element | null): boolean {
  if (!element) return false;
  if (element.tagName === 'TEXTAREA' || (element as HTMLElement).isContentEditable) return true;
  if (element.tagName !== 'INPUT') return false;
  return !/^(range|checkbox|radio|button|color|file)$/.test((element as HTMLInputElement).type);
}

/** A field that uses letters itself. */
export const isWritableField = (element: Element | null): boolean =>
  isEditable(element) || element?.tagName === 'SELECT';

/** True while somebody is writing in one of Echo's own windows. */
export function isTypingInEcho(): boolean {
  const windows = [window, ...Object.values(usePanelWindowStore.getState().hosts)];
  return windows.some(
    (host) => host.document.hasFocus() && isEditable(host.document.activeElement),
  );
}

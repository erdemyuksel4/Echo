import { comboTypesText } from '@echo/shared';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { isWritableField } from './typing';

/** Keys that do something else in Echo and also type a character. */
function isAssigned(code: string): boolean {
  const { openKey, shortcuts } = useOverlayStore.getState();
  const { inputMode, pttKey, currentChannelId } = useVoiceStore.getState();
  const combos = [openKey?.combo, ...Object.values(shortcuts).map((binding) => binding?.combo)];
  if (inputMode === 'ptt' && currentChannelId) combos.push(pttKey);
  return combos.some((combo) => combo && comboTypesText(combo) && combo.split('+').at(-1) === code);
}

/** Whether a dialog or menu lies over the panels. */
export const isCovered = (): boolean =>
  document.querySelector('[data-backdrop], [role=menu]') !== null;

/**
 * Writing without clicking the message box first: the first letter moves the focus there, and the
 * browser then types that letter into it. The box is not focused from the start, because the keys
 * for views, push-to-talk and other shortcuts rest while a field has the focus.
 */
export function typeToChat(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return;
  const isLetter = event.key.length === 1 && event.key !== ' ';
  if (!isLetter && event.key !== 'Dead') return;
  // AltGr arrives as Ctrl+Alt and types a character on Turkish keyboards.
  const isAltGr = event.getModifierState('AltGraph');
  const isPaste = event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'KeyV';
  if ((event.ctrlKey || event.altKey || event.metaKey) && !isAltGr && !isPaste) return;
  const { activeElement } = document;
  if (isWritableField(activeElement) || activeElement?.closest('[role=dialog]')) return;
  if (isCovered() || (!isPaste && isAssigned(event.code))) return;

  const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-message-box]')];
  const box = boxes.find((candidate) => candidate.offsetParent !== null);
  if (!box) return;
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}

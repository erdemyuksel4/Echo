import { useEffect, useRef } from 'react';
import { comboFromKeys, type KeyBinding } from '@echo/shared';
import { labelOfCombo } from '../services/keyLabels';

/**
 * Reads the next key or combination while recording. It counts when its last key is released, so
 * a key that is still held does not trigger what it has just been assigned to.
 */
export function useKeyRecorder(
  isRecording: boolean,
  onRecord: (binding: KeyBinding | null) => void,
  onCancel: () => void,
): void {
  const callbacks = useRef({ onRecord, onCancel });
  useEffect(() => {
    callbacks.current = { onRecord, onCancel };
  });

  useEffect(() => {
    if (!isRecording) return;
    // A key that is already assigned would otherwise run its action instead of arriving here.
    void window.echoApi.overlay.suspendHotkeys(true);
    const held = new Set<string>();
    let last: { code: string; combo: string | null } | null = null;

    const press = (event: Event, code: string): void => {
      event.preventDefault();
      event.stopPropagation();
      if (held.has(code)) return;
      held.add(code);
      last = { code, combo: comboFromKeys(held, code) };
    };
    const release = (event: Event, code: string): void => {
      event.preventDefault();
      event.stopPropagation();
      held.delete(code);
      if (last?.code !== code) return;
      const { combo } = last;
      last = null;
      if (!combo) callbacks.current.onRecord(null);
      else void labelOfCombo(combo).then((label) => callbacks.current.onRecord({ combo, label }));
    };

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return press(e, e.code);
      e.preventDefault();
      e.stopPropagation();
      callbacks.current.onCancel();
    };
    const handleKeyUp = (e: KeyboardEvent): void => release(e, e.code);
    const mouseCode = (e: MouseEvent): string | null =>
      ({ 1: 'Mouse3', 3: 'Mouse4', 4: 'Mouse5' })[e.button] ?? null;
    const handleMouseDown = (e: MouseEvent): void => {
      const code = mouseCode(e);
      if (code) press(e, code);
    };
    const handleMouseUp = (e: MouseEvent): void => {
      const code = mouseCode(e);
      if (code) release(e, code);
    };
    const cancel = (): void => callbacks.current.onCancel();

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('mouseup', handleMouseUp, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('mouseup', handleMouseUp, true);
      window.removeEventListener('blur', cancel);
      void window.echoApi.overlay.suspendHotkeys(false);
    };
  }, [isRecording]);
}

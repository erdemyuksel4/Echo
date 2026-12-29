import { describe, expect, it } from 'vitest';
import {
  acceleratorToCombo,
  codeOfHelperKey,
  comboFromKeys,
  comboToAccelerator,
  comboTypesText,
  helperKeyOf,
  isKeyCombo,
  KeyBindingSchema,
  KeyTracker,
  reservationOf,
} from '../keyBinding';

describe('keeping a combination for Echo', () => {
  it('names the modifiers and the place of the key', () => {
    expect(reservationOf('Super+Backquote')).toBe('8 41');
    expect(reservationOf('Ctrl+Alt+Shift+KeyQ')).toBe('7 16');
  });

  it.each(['Backquote', 'Shift+KeyQ', 'Ctrl+Mouse4', 'Ctrl+AltLeft', 'nonsense'])(
    'leaves %s to the active program',
    (combo) => {
      expect(reservationOf(combo)).toBeNull();
    },
  );
});

describe('key names', () => {
  it.each([
    ['Equal', '13'],
    ['KeyM', '50'],
    ['F12', '88'],
    ['F24', '118'],
    ['NumpadSubtract', '74'],
    ['AltRight', '57400'],
    ['ArrowUp', '57416'],
    ['Mouse4', 'm4'],
  ])('%s is %s for the helper and back', (code, key) => {
    expect(helperKeyOf(code)).toBe(key);
    expect(codeOfHelperKey(key)).toBe(code);
  });

  it.each(['', 'm1', 'm9', '13x', '9999', 'Equal'])('rejects %j from the helper', (key) => {
    expect(codeOfHelperKey(key)).toBeNull();
  });
});

describe('key combinations', () => {
  it('can be a single key, a modifier or both', () => {
    for (const combo of ['Equal', 'AltLeft', 'Ctrl+KeyM', 'Ctrl+ShiftLeft', 'Mouse5']) {
      expect(isKeyCombo(combo)).toBe(true);
    }
    for (const combo of ['', 'Ctrl', 'Shift+Ctrl+KeyM', 'Alt+AltLeft', 'Foo+KeyM', 'Mouse1']) {
      expect(isKeyCombo(combo)).toBe(false);
    }
  });

  it('are read from the held keys', () => {
    expect(comboFromKeys(['Equal'], 'Equal')).toBe('Equal');
    expect(comboFromKeys(['ShiftRight', 'ControlLeft', 'KeyM'], 'KeyM')).toBe('Ctrl+Shift+KeyM');
    expect(comboFromKeys(['ControlLeft', 'AltRight'], 'AltRight')).toBe('AltRight');
    expect(comboFromKeys(['ControlLeft', 'AltRight', 'KeyQ'], 'KeyQ')).toBe('Alt+KeyQ');
    expect(comboFromKeys([], 'Unidentified')).toBeNull();
  });

  it('convert to and from the older form', () => {
    for (const [accelerator, combo] of [
      ['Ctrl+M', 'Ctrl+KeyM'],
      ['Alt+1', 'Alt+Digit1'],
      ['F9', 'F9'],
      ['Alt+Up', 'Alt+ArrowUp'],
    ] as const) {
      expect(acceleratorToCombo(accelerator)).toBe(combo);
      expect(comboToAccelerator(combo)).toBe(accelerator);
    }
    expect(comboToAccelerator('Equal')).toBeNull();
    expect(comboToAccelerator('AltLeft')).toBeNull();
  });

  it('know which of them also type', () => {
    expect(['Equal', 'Shift+KeyM', 'Space', 'NumpadSubtract'].every(comboTypesText)).toBe(true);
    expect(['F9', 'Ctrl+KeyM', 'AltLeft', 'Mouse4', 'CapsLock'].some(comboTypesText)).toBe(false);
  });

  it('are checked before they are stored', () => {
    expect(KeyBindingSchema.safeParse({ combo: 'Equal', label: '-' }).success).toBe(true);
    expect(KeyBindingSchema.safeParse({ combo: 'Equal', label: '' }).success).toBe(false);
    expect(KeyBindingSchema.safeParse({ combo: 'Nope', label: 'x' }).success).toBe(false);
  });
});

describe('KeyTracker', () => {
  const create = (bindings: Record<string, string>) => {
    const tracker = new KeyTracker<string>();
    const list = Object.entries(bindings).map(([id, combo]) => ({ id, combo }));
    return { tracker, codes: tracker.setBindings(list) };
  };

  it('watches only the keys it needs', () => {
    expect([...create({ mute: 'Equal' }).codes]).toEqual(['Equal']);
    expect(create({ mute: 'Ctrl+KeyM' }).codes).toEqual(
      new Set(['KeyM', 'ControlLeft', 'ControlRight']),
    );
  });

  it('starts once while a key repeats', () => {
    const { tracker } = create({ mute: 'Equal' });
    expect(tracker.press('Equal')).toEqual(['mute']);
    expect(tracker.press('Equal')).toEqual([]);
    expect(tracker.release('Equal')).toEqual(['mute']);
    expect(tracker.press('Equal')).toEqual(['mute']);
  });

  it('ignores other held keys but prefers the longer combination', () => {
    const { tracker } = create({ mute: 'KeyM', deafen: 'Ctrl+KeyM' });
    tracker.press('ShiftLeft');
    expect(tracker.press('KeyM')).toEqual(['mute']);
    tracker.release('KeyM');
    tracker.press('ControlRight');
    expect(tracker.press('KeyM')).toEqual(['deafen']);
  });

  it('ends when any key of the combination goes up', () => {
    const { tracker } = create({ talk: 'Ctrl+KeyV' });
    tracker.press('ControlLeft');
    expect(tracker.press('KeyV')).toEqual(['talk']);
    expect(tracker.release('ControlLeft')).toEqual(['talk']);
    expect(tracker.release('KeyV')).toEqual([]);
  });

  it('keeps held keys when the bindings change and forgets them on reset', () => {
    const { tracker } = create({ talk: 'KeyV' });
    tracker.press('KeyV');
    tracker.setBindings([{ id: 'talk', combo: 'KeyV' }]);
    expect(tracker.press('KeyV')).toEqual([]);
    expect(tracker.reset()).toEqual(['talk']);
    expect(tracker.press('KeyV')).toEqual(['talk']);
  });

  it('ends a combination whose binding was removed meanwhile', () => {
    const { tracker } = create({ talk: 'KeyV' });
    tracker.press('KeyV');
    tracker.setBindings([]);
    expect(tracker.release('KeyV')).toEqual(['talk']);
  });
});

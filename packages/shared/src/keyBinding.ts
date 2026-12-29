import { z } from 'zod';

const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Super'] as const;
type Modifier = (typeof MODIFIERS)[number];

const MODIFIER_KEYS: Record<Modifier, readonly [string, string]> = {
  Ctrl: ['ControlLeft', 'ControlRight'],
  Alt: ['AltLeft', 'AltRight'],
  Shift: ['ShiftLeft', 'ShiftRight'],
  Super: ['MetaLeft', 'MetaRight'],
};

const sequence = (first: number, codes: string[]): [string, number][] =>
  codes.map((code, index) => [code, first + index]);
const letters = (text: string): string[] => [...text].map((letter) => `Key${letter}`);
const extended = (scan: number): number => 0xe000 + scan;

/**
 * Keys by the name browsers give them and their scan code, which stands for the place on the
 * keyboard and not the printed character. Extended keys have 0xE000 added.
 */
const SCAN_CODES = new Map<string, number>([
  ...sequence(
    0x02,
    [...'1234567890'].map((digit) => `Digit${digit}`),
  ),
  ...sequence(0x0c, ['Minus', 'Equal', 'Backspace', 'Tab']),
  ...sequence(0x10, [...letters('QWERTYUIOP'), 'BracketLeft', 'BracketRight', 'Enter']),
  ...sequence(0x1d, ['ControlLeft', ...letters('ASDFGHJKL'), 'Semicolon', 'Quote', 'Backquote']),
  ...sequence(0x2a, ['ShiftLeft', 'Backslash', ...letters('ZXCVBNM')]),
  ...sequence(0x33, ['Comma', 'Period', 'Slash', 'ShiftRight', 'NumpadMultiply', 'AltLeft']),
  ...sequence(0x39, ['Space', 'CapsLock']),
  ...sequence(
    0x3b,
    Array.from({ length: 10 }, (_, index) => `F${index + 1}`),
  ),
  ...sequence(0x45, ['NumLock', 'ScrollLock', 'Numpad7', 'Numpad8', 'Numpad9', 'NumpadSubtract']),
  ...sequence(0x4b, ['Numpad4', 'Numpad5', 'Numpad6', 'NumpadAdd', 'Numpad1', 'Numpad2']),
  ...sequence(0x51, ['Numpad3', 'Numpad0', 'NumpadDecimal']),
  ...sequence(0x56, ['IntlBackslash', 'F11', 'F12']),
  ...sequence(
    0x64,
    Array.from({ length: 11 }, (_, index) => `F${index + 13}`),
  ),
  ['F24', 0x76],
  ['NumpadEnter', extended(0x1c)],
  ['ControlRight', extended(0x1d)],
  ['NumpadDivide', extended(0x35)],
  ['AltRight', extended(0x38)],
  ['Home', extended(0x47)],
  ['ArrowUp', extended(0x48)],
  ['PageUp', extended(0x49)],
  ['ArrowLeft', extended(0x4b)],
  ['ArrowRight', extended(0x4d)],
  ['End', extended(0x4f)],
  ['ArrowDown', extended(0x50)],
  ['PageDown', extended(0x51)],
  ['Insert', extended(0x52)],
  ['Delete', extended(0x53)],
  ['MetaLeft', extended(0x5b)],
  ['MetaRight', extended(0x5c)],
  ['ContextMenu', extended(0x5d)],
]);
const CODES_BY_SCAN = new Map([...SCAN_CODES].map(([code, scan]) => [scan, code]));
/** Middle and side buttons; the left and right one are needed for everything else. */
const MOUSE_CODES = ['Mouse3', 'Mouse4', 'Mouse5'];

/** Name of a key in the messages of the key helper: a scan code, or m3 to m5. */
export function helperKeyOf(code: string): string | null {
  if (MOUSE_CODES.includes(code)) return code.replace('Mouse', 'm');
  return SCAN_CODES.get(code)?.toString() ?? null;
}

export function codeOfHelperKey(key: string): string | null {
  const code = key.startsWith('m')
    ? key.replace('m', 'Mouse')
    : CODES_BY_SCAN.get(Number.parseInt(key, 10));
  return code && helperKeyOf(code) === key ? code : null;
}

interface ParsedCombo {
  modifiers: Modifier[];
  /** The key that completes the combination; it can be a modifier key itself. */
  main: string;
}

function parseCombo(combo: string): ParsedCombo | null {
  const parts = combo.split('+');
  const main = parts.pop() ?? '';
  if (helperKeyOf(main) === null) return null;
  const modifiers = MODIFIERS.filter((modifier) => parts.includes(modifier));
  const isOrdered = modifiers.join('+') === parts.join('+');
  const isOwnModifier = modifiers.some((modifier) => MODIFIER_KEYS[modifier].includes(main));
  return isOrdered && !isOwnModifier ? { modifiers, main } : null;
}

export const isKeyCombo = (combo: string): boolean => parseCombo(combo) !== null;

/** The combination made of all held keys, completed by the one pressed last. */
export function comboFromKeys(held: Iterable<string>, main: string): string | null {
  const keys = new Set(held);
  // Alt Gr arrives together with a left Ctrl nobody pressed.
  if (keys.has('AltRight')) keys.delete('ControlLeft');
  const modifiers = MODIFIERS.filter(
    (modifier) =>
      !MODIFIER_KEYS[modifier].includes(main) &&
      MODIFIER_KEYS[modifier].some((code) => keys.has(code)),
  );
  const combo = [...modifiers, main].join('+');
  return isKeyCombo(combo) ? combo : null;
}

const RESERVE_FLAGS: Record<Modifier, number> = { Alt: 1, Ctrl: 2, Shift: 4, Super: 8 };

/**
 * What the key helper needs to have Windows keep a combination for Echo: modifiers and scan code.
 * Null where that would take a key away from typing, or where Windows cannot do it.
 */
export function reservationOf(combo: string): string | null {
  const parsed = parseCombo(combo);
  const scan = parsed && SCAN_CODES.get(parsed.main);
  if (!scan || !parsed.modifiers.some((modifier) => modifier !== 'Shift')) return null;
  if (Object.values(MODIFIER_KEYS).some((codes) => codes.includes(parsed.main))) return null;
  const flags = parsed.modifiers.reduce((sum, modifier) => sum + RESERVE_FLAGS[modifier], 0);
  return `${flags} ${scan}`;
}

const TYPING_KEY =
  /^(Key.|Digit.|Numpad.+|Minus|Equal|Bracket.+|Semicolon|Quote|Backquote|Backslash|IntlBackslash|Comma|Period|Slash|Space|Enter|Tab|Backspace|Delete)$/;

/** True when the same key press also writes or changes text in the active program. */
export function comboTypesText(combo: string): boolean {
  const parsed = parseCombo(combo);
  if (!parsed) return false;
  return parsed.modifiers.every((m) => m === 'Shift') && TYPING_KEY.test(parsed.main);
}

const ACCELERATOR_KEY =
  /^([A-Z0-9]|F\d+|Space|Tab|Insert|Delete|Home|End|PageUp|PageDown|Up|Down|Left|Right)$/;

/** The same keys in the form Electron registers with Windows, where one exists. */
export function comboToAccelerator(combo: string): string | null {
  const parsed = parseCombo(combo);
  if (!parsed) return null;
  const key = parsed.main.replace(/^(Key|Digit|Arrow)/, '');
  return ACCELERATOR_KEY.test(key) ? [...parsed.modifiers, key].join('+') : null;
}

export function acceleratorToCombo(accelerator: string): string | null {
  const parts = accelerator.split('+');
  const key = parts.pop() ?? '';
  const code = /^[A-Z]$/.test(key)
    ? `Key${key}`
    : /^\d$/.test(key)
      ? `Digit${key}`
      : /^(Up|Down|Left|Right)$/.test(key)
        ? `Arrow${key}`
        : key;
  const combo = [...parts, code].join('+');
  return isKeyCombo(combo) ? combo : null;
}

export const KeyBindingSchema = z.object({
  /** Such as "Equal", "Ctrl+KeyM" or "AltLeft". */
  combo: z.string().max(64).refine(isKeyCombo),
  /** What the person sees; it depends on their keyboard layout. */
  label: z.string().trim().min(1).max(48),
});
export type KeyBinding = z.infer<typeof KeyBindingSchema>;

interface Tracked<Id> extends ParsedCombo {
  id: Id;
}

/** Follows which keys are held and says which combinations start and end. */
export class KeyTracker<Id extends string> {
  private bindings: Tracked<Id>[] = [];
  private readonly held = new Set<string>();
  private active: Tracked<Id>[] = [];

  /** Every key that has to be watched for the given combinations. */
  setBindings(bindings: { id: Id; combo: string }[]): Set<string> {
    this.bindings = bindings.flatMap(({ id, combo }) => {
      const parsed = parseCombo(combo);
      return parsed ? [{ id, ...parsed }] : [];
    });
    const codes = new Set(
      this.bindings.flatMap(({ main, modifiers }) => [
        main,
        ...modifiers.flatMap((modifier) => MODIFIER_KEYS[modifier]),
      ]),
    );
    for (const code of this.held) {
      if (!codes.has(code)) this.held.delete(code);
    }
    return codes;
  }

  /**
   * Returns what starts. Other held keys do not matter, since games need theirs, but when two
   * combinations fit, only the longer one counts: Ctrl+M is not also M.
   */
  press(code: string): Id[] {
    if (this.held.has(code)) return [];
    this.held.add(code);
    const fitting = this.bindings.filter(
      (binding) =>
        binding.main === code &&
        binding.modifiers.every((m) => MODIFIER_KEYS[m].some((key) => this.held.has(key))),
    );
    const longest = Math.max(0, ...fitting.map((binding) => binding.modifiers.length));
    const started = fitting.filter((binding) => binding.modifiers.length === longest);
    this.active.push(...started);
    return started.map((binding) => binding.id);
  }

  /** Returns what ends: letting go of any key of a combination ends it. */
  release(code: string): Id[] {
    this.held.delete(code);
    const isHeld = (binding: Tracked<Id>): boolean =>
      binding.main !== code &&
      binding.modifiers.every(
        (m) => !MODIFIER_KEYS[m].includes(code) || MODIFIER_KEYS[m].some((k) => this.held.has(k)),
      );
    const ended = this.active.filter((binding) => !isHeld(binding));
    this.active = this.active.filter(isHeld);
    return ended.map((binding) => binding.id);
  }

  /** Forgets every held key, for when their release may have been missed. */
  reset(): Id[] {
    const ended = this.active.map((binding) => binding.id);
    this.active = [];
    this.held.clear();
    return ended;
  }
}

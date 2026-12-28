/** Not part of TypeScript's DOM types yet. */
interface KeyboardWithLayout {
  getLayoutMap?: () => Promise<ReadonlyMap<string, string>>;
}

const LABELS: Record<string, string> = {
  Super: 'Windows',
  ControlLeft: 'Sol Ctrl',
  ControlRight: 'Sağ Ctrl',
  AltLeft: 'Sol Alt',
  AltRight: 'Alt Gr',
  ShiftLeft: 'Sol Shift',
  ShiftRight: 'Sağ Shift',
  MetaLeft: 'Sol Windows',
  MetaRight: 'Sağ Windows',
  ContextMenu: 'Menü',
  Space: 'Boşluk',
  CapsLock: 'Caps Lock',
  NumLock: 'Num Lock',
  ScrollLock: 'Scroll Lock',
  PageUp: 'Page Up',
  PageDown: 'Page Down',
  ArrowUp: 'Yukarı ok',
  ArrowDown: 'Aşağı ok',
  ArrowLeft: 'Sol ok',
  ArrowRight: 'Sağ ok',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num ,',
  NumpadEnter: 'Num Enter',
  Mouse3: 'Orta fare tuşu',
  Mouse4: 'Fare yan tuşu 1',
  Mouse5: 'Fare yan tuşu 2',
};

/** What is printed on the keys: the same place says "-" on one keyboard and "=" on another. */
export async function labelOfCombo(combo: string): Promise<string> {
  const { keyboard } = navigator as Navigator & { keyboard?: KeyboardWithLayout };
  const layout = await keyboard?.getLayoutMap?.().catch(() => undefined);
  return combo
    .split('+')
    .map((code) => {
      const label = LABELS[code] ?? layout?.get(code)?.trim();
      if (label) return LABELS[code] ?? label.toLocaleUpperCase('tr');
      return code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
    })
    .join('+');
}

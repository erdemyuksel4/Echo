import React, { useState } from 'react';
import {
  Bold,
  Code,
  EyeOff,
  Heading1,
  Italic,
  Quote,
  Strikethrough,
  Type,
  Underline,
  AArrowDown,
  type LucideIcon,
} from 'lucide-react';
import { applyFormat, TEXT_FORMATS, type TextFormat } from '../services/textFormat';

const ICONS: Record<TextFormat, LucideIcon> = {
  bold: Bold,
  italic: Italic,
  underline: Underline,
  strike: Strikethrough,
  spoiler: EyeOff,
  code: Code,
  heading: Heading1,
  small: AArrowDown,
  quote: Quote,
};
const FORMATS = Object.keys(ICONS) as TextFormat[];
const KEYS: Partial<Record<TextFormat, string>> = {
  bold: 'Ctrl+B',
  italic: 'Ctrl+I',
  underline: 'Ctrl+U',
};

/** Formats what is selected in a text field and gives the new text to `onChange`. */
export function formatSelection(
  input: HTMLInputElement | null,
  format: TextFormat,
  onChange: (text: string) => void,
): void {
  if (!input) return;
  const end = input.selectionEnd ?? input.value.length;
  const next = applyFormat(input.value, input.selectionStart ?? end, end, format);
  onChange(next.text);
  setTimeout(() => {
    input.focus();
    input.setSelectionRange(next.start, next.end);
  }, 0);
}

interface Props {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (text: string) => void;
}

/** The button with the text formats, for the row of a message field. */
export const FormatMenu: React.FC<Props> = ({ inputRef, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div
      className="shrink-0"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !isOpen) return;
        e.stopPropagation();
        setIsOpen(false);
      }}
    >
      <button
        type="button"
        title="Yazı biçimi"
        aria-label="Yazı biçimi"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={`icon-button ${isOpen ? '!bg-accent text-white' : '!bg-transparent hover:!bg-raised'}`}
      >
        <Type className="h-4 w-4" />
      </button>
      {isOpen && (
        <div
          role="menu"
          aria-label="Yazı biçimi"
          className="absolute bottom-full left-0 z-30 mb-3 grid w-[300px] max-w-full grid-cols-2 gap-0.5 rounded-2xl bg-ink p-2 shadow-panel"
        >
          {FORMATS.map((format) => {
            const Icon = ICONS[format];
            return (
              <button
                key={format}
                type="button"
                role="menuitem"
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-fg-soft hover:bg-raised hover:text-white"
                onClick={() => {
                  setIsOpen(false);
                  formatSelection(inputRef.current, format, onChange);
                }}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{TEXT_FORMATS[format].label}</span>
                <span className="text-[11px] text-fg-faint">{KEYS[format]}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

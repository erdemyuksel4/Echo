import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, type LucideIcon } from 'lucide-react';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useHostWindow } from '../../hooks/useHostWindow';

export interface MenuPosition {
  x: number;
  y: number;
}

interface MenuAction {
  type?: 'action';
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  isDanger?: boolean;
  isDisabled?: boolean;
  /** Shows a tick; leave out for items that are not a setting. */
  isChecked?: boolean;
}

interface MenuSlider {
  type: 'slider';
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}

interface MenuSeparator {
  type: 'separator';
}

interface MenuEmojis {
  type: 'emojis';
  emojis: string[];
  onSelect: (emoji: string) => void;
}

export type MenuItem = MenuAction | MenuSlider | MenuSeparator | MenuEmojis;

/** Lets callers write `condition && item` in their lists. */
export type MenuItems = (MenuItem | false | '' | null | undefined)[];

interface Props {
  position: MenuPosition;
  title?: string;
  items: MenuItems;
  onClose: () => void;
}

const MARGIN = 8;

/** Drops separators at the ends and next to each other, left over by hidden items. */
function tidy(items: MenuItems): MenuItem[] {
  const shown = items.filter((item): item is MenuItem => Boolean(item));
  return shown.filter((item, i) => {
    if (item.type !== 'separator') return true;
    const rest = shown.slice(i + 1);
    return i > 0 && rest.length > 0 && rest[0]?.type !== 'separator';
  });
}

/** Keeps its own value, because the list of items is built only once. */
const SliderItem: React.FC<{ item: MenuSlider }> = ({ item }) => {
  const [value, setValue] = useState(item.value);
  return (
    <label className="block px-2.5 py-1.5 text-xs text-fg-soft">
      <span className="mb-1 flex justify-between">
        <span>{item.label}</span>
        <span className="text-fg-mute">%{value}</span>
      </span>
      <input
        type="range"
        min={0}
        max={item.max}
        step={5}
        value={value}
        onChange={(e) => {
          setValue(Number(e.target.value));
          item.onChange(Number(e.target.value));
        }}
        className="w-full cursor-pointer accent-accent-hi"
      />
    </label>
  );
};

export const ContextMenu: React.FC<Props> = ({ position, title, items, onClose }) => {
  const hostWindow = useHostWindow();
  const hostDocument = hostWindow.document;
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState(position);
  useEscapeClose(true, onClose);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const { width, height } = menu.getBoundingClientRect();
    setPlace({
      x: Math.max(MARGIN, Math.min(position.x, hostWindow.innerWidth - width - MARGIN)),
      y: Math.max(MARGIN, Math.min(position.y, hostWindow.innerHeight - height - MARGIN)),
    });
  }, [position, hostWindow]);

  useEffect(() => {
    const previous = hostDocument.activeElement;
    menuRef.current?.focus();
    const closeOutside = (event: Event): void => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    hostDocument.addEventListener('mousedown', closeOutside, true);
    hostDocument.addEventListener('wheel', closeOutside, true);
    hostWindow.addEventListener('blur', onClose);
    return () => {
      hostDocument.removeEventListener('mousedown', closeOutside, true);
      hostDocument.removeEventListener('wheel', closeOutside, true);
      hostWindow.removeEventListener('blur', onClose);
      (previous as HTMLElement | null)?.focus?.();
    };
  }, [hostDocument, hostWindow, onClose]);

  const moveFocus = (event: React.KeyboardEvent): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target as HTMLElement;
    event.preventDefault();
    const entries = [
      ...(menuRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input') ?? []),
    ];
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const index = entries.indexOf(target);
    const next = index < 0 && step < 0 ? entries.length - 1 : index + step;
    entries[(next + entries.length) % entries.length]?.focus();
  };

  const renderItem = (item: MenuItem, index: number): React.ReactNode => {
    if (item.type === 'separator') {
      return <div key={index} role="separator" className="my-1 h-px bg-line" />;
    }
    if (item.type === 'slider') return <SliderItem key={index} item={item} />;
    if (item.type === 'emojis') {
      return (
        <div key={index} className="flex justify-between px-1 py-1">
          {item.emojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              aria-label={`${emoji} tepkisi`}
              onClick={() => {
                onClose();
                item.onSelect(emoji);
              }}
              className="rounded-lg p-1 text-base outline-none hover:bg-raised focus-visible:bg-raised"
            >
              {emoji}
            </button>
          ))}
        </div>
      );
    }
    const { label, icon: Icon, onSelect, isDanger, isDisabled, isChecked } = item;
    const isSetting = isChecked !== undefined;
    return (
      <button
        key={index}
        type="button"
        role={isSetting ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={isSetting ? isChecked : undefined}
        disabled={isDisabled}
        onClick={() => {
          onClose();
          onSelect();
        }}
        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] outline-none disabled:opacity-40 ${
          isDanger
            ? 'text-rose-400 hover:bg-rose-600 hover:text-white focus-visible:bg-rose-600 focus-visible:text-white'
            : 'text-fg hover:bg-accent hover:text-white focus-visible:bg-accent focus-visible:text-white'
        }`}
      >
        {Icon && <Icon className="h-4 w-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {isChecked && <Check className="h-4 w-4 shrink-0" />}
      </button>
    );
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={moveFocus}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: place.x, top: place.y }}
      className="no-drag fixed z-[100] max-h-[calc(100vh-16px)] w-60 overflow-y-auto rounded-xl bg-ink p-1.5 shadow-panel !outline-none"
    >
      {title && (
        <div className="truncate px-2.5 py-1 text-xs font-semibold text-fg-mute">{title}</div>
      )}
      {tidy(items).map(renderItem)}
    </div>,
    // Only the full-screen element and what is inside it are drawn in full screen
    hostDocument.fullscreenElement ?? hostDocument.body,
  );
};

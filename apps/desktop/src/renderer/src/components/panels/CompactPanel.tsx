import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pin } from 'lucide-react';
import { SLOTS, type SlotId } from '@echo/shared';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { FlyoutContext } from '../../hooks/usePanelForm';
import { useLayoutStore } from '../../stores/useLayoutStore';
import { PanelDockStrip } from './PanelDockStrip';

const MARGIN = 8;
const GAP = 12;
const SERVERS_WIDTH = 268;

/** The full panel beside its small form, until something is picked or clicked elsewhere. */
const Flyout: React.FC<{
  id: SlotId;
  anchor: HTMLElement;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ id, anchor, onClose, children }) => {
  const { layout, resize } = useLayoutStore();
  const width = id === 'servers' ? SERVERS_WIDTH : layout.sizes[id].width;
  const ref = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  useEscapeClose(true, onClose);

  useLayoutEffect(() => {
    const flyout = ref.current;
    if (!flyout) return;
    const update = (): void => {
      const box = anchor.getBoundingClientRect();
      const fitsRight = box.right + GAP + width + MARGIN <= window.innerWidth;
      const left = fitsRight ? box.right + GAP : box.left - GAP - width;
      const top = Math.min(box.top, window.innerHeight - flyout.offsetHeight - MARGIN);
      setPlace({ left: Math.max(MARGIN, left), top: Math.max(MARGIN, top) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(flyout);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [anchor, width]);

  useEffect(() => {
    // Menus, cards and dialogs opened from here lie outside of the panels, so they do not close it.
    const closeOutside = (event: MouseEvent): void => {
      const target = event.target as Element;
      if (anchor.contains(target) || ref.current?.contains(target)) return;
      if (target.closest('[data-panel-row]') || target.matches('html, body, #root, [data-empty]')) {
        onClose();
      }
    };
    document.addEventListener('mousedown', closeOutside, true);
    return () => document.removeEventListener('mousedown', closeOutside, true);
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      data-flyout={id}
      role="dialog"
      aria-label={SLOTS[id].title}
      style={{ ...place, width }}
      className="layout-slot flyout !fixed z-40 max-h-[calc(100vh-16px)]"
      onClick={(event) => {
        if ((event.target as Element).closest('[data-pick]')) onClose();
      }}
    >
      <FlyoutContext.Provider value={true}>{children}</FlyoutContext.Provider>
      <button
        type="button"
        title="Hep açık tut"
        aria-label={`${SLOTS[id].title}: hep açık tut`}
        onClick={() => resize(id, { mode: 'flex' })}
        className="absolute -right-2 -top-2 z-30 flex h-7 w-7 items-center justify-center rounded-full bg-raised text-fg-soft shadow-panel transition-colors hover:bg-accent hover:text-white"
      >
        <Pin className="h-3.5 w-3.5" />
      </button>
    </div>,
    document.body,
  );
};

interface Props {
  /** The chat has no small form. */
  id: Exclude<SlotId, 'main'>;
  label: string;
  /** What the button that opens the full panel shows. */
  icon: React.ReactNode;
  /** The full panel. */
  full: React.ReactNode;
  children?: React.ReactNode;
}

/** The small form of a panel: a button that opens all of it for a moment, and a few shortcuts. */
export const CompactPanel: React.FC<Props> = ({ id, label, icon, full, children }) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  return (
    <>
      <div
        ref={setAnchor}
        data-compact={id}
        className="panel relative flex max-h-full shrink-0 select-none flex-col items-center"
      >
        <PanelDockStrip id={id} />
        <div className="flex min-h-0 w-full flex-auto flex-wrap content-start items-center justify-center gap-2.5 overflow-y-auto overflow-x-hidden px-2 pb-3 pt-[18px]">
          <button
            type="button"
            title={label}
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((open) => !open)}
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors ${
              isOpen ? 'bg-raised' : 'bg-card hover:bg-raised'
            }`}
          >
            {icon}
          </button>
          {children}
        </div>
      </div>
      {isOpen && anchor && (
        <Flyout id={id} anchor={anchor} onClose={close}>
          {full}
        </Flyout>
      )}
    </>
  );
};

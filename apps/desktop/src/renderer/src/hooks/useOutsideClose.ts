import React, { useEffect, useRef } from 'react';

/** The button that was pressed last; when something opens, that is what opened it. */
let lastButton: Element | null = null;
document.addEventListener(
  'click',
  (event) => {
    lastButton = event.target instanceof Element ? event.target.closest('button') : null;
  },
  true,
);

/** Menus and windows that lie over this one; a click there is not a click beside it. */
const LAYERS = '[role="menu"], [role="dialog"], [data-backdrop]';

/**
 * Closes a window or popover by a click anywhere beside it. The button that opened it, or one
 * that matches `opener`, only closes it then and does not open it again.
 */
export function useOutsideClose(
  ref: React.RefObject<HTMLElement | null>,
  isOpen: boolean,
  onClose: (() => void) | undefined,
  opener?: string,
): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const host = ref.current?.ownerDocument;
    if (!isOpen || !host) return;
    const openedBy = lastButton;
    let isPressedOutside = false;

    const isOutside = (target: EventTarget | null): target is Element => {
      const element = ref.current;
      if (!(target instanceof Element) || !element || element.contains(target)) return false;
      const layer = target.closest(LAYERS);
      return !layer || layer.contains(element);
    };
    // Text that is selected from the inside to the outside must not close it.
    const press = (event: Event): void => {
      isPressedOutside = isOutside(event.target);
    };
    const click = (event: Event): void => {
      if (!isPressedOutside || !onCloseRef.current || !isOutside(event.target)) return;
      isPressedOutside = false;
      const isOpener = openedBy?.contains(event.target) || (opener && event.target.closest(opener));
      if (isOpener) event.stopPropagation();
      onCloseRef.current();
    };
    host.addEventListener('pointerdown', press, true);
    host.addEventListener('click', click, true);
    return () => {
      host.removeEventListener('pointerdown', press, true);
      host.removeEventListener('click', click, true);
    };
  }, [ref, isOpen, opener]);
}

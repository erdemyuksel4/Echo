import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { SlotId } from '@echo/shared';
import { useLayoutStore } from '../stores/useLayoutStore';
import { useHostWindow } from './useHostWindow';

/** True inside a panel that is only opened for a moment. */
export const FlyoutContext = createContext(false);

/** A panel is drawn small when it was made minimal, but never in its own window. */
export function useIsCompact(id: SlotId): boolean {
  const isMinimal = useLayoutStore((s) => s.layout.sizes[id].mode === 'minimal');
  const isDocked = useHostWindow() === window;
  const isInFlyout = useContext(FlyoutContext);
  return isMinimal && isDocked && !isInFlyout;
}

/** The inner size of an element in any window, without its scroll bar. */
export function useElementSize(element: HTMLElement | null): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!element) return;
    const measure = (): void => {
      const { clientWidth: width, clientHeight: height } = element;
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    };
    measure();
    const host = (element.ownerDocument.defaultView ?? window) as Window & typeof globalThis;
    const observer = new host.ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return size;
}

export function useElementWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = (): void => setWidth(element.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

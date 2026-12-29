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

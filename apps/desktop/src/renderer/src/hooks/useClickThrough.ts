import { useEffect } from 'react';
import { useOverlayStore } from '../stores/useOverlayStore';

/** Layout around the panels is marked with data-empty; everything else takes its own clicks. */
function isEmptyPlace(target: EventTarget | null): boolean {
  if (document.querySelector('[role=menu]')) return false;
  if (!(target instanceof Element)) return true;
  return target.matches('html, body, #root, [data-empty]');
}

/** Lets clicks on empty places of the open overlay reach the application behind it. */
export function useClickThrough(): void {
  const isActive = useOverlayStore(
    (s) => s.mode === 'open' && s.clickThrough && !s.isPlacingWidget,
  );

  useEffect(() => {
    if (!isActive) return;
    let wasEmpty = false;
    const update = (target: EventTarget | null): void => {
      const isEmpty = isEmptyPlace(target);
      if (isEmpty === wasEmpty) return;
      wasEmpty = isEmpty;
      window.echoApi.overlay.setPointerOverEmpty(isEmpty);
    };
    const handleMove = (event: MouseEvent): void => {
      // A drag, such as selecting text, may leave the panel without letting go of it.
      if (event.buttons === 0) update(event.target);
    };
    const stopPointer = window.echoApi.overlay.onPointer(({ x, y }) =>
      update(document.elementFromPoint(x, y)),
    );
    document.addEventListener('mousemove', handleMove);
    return () => {
      document.removeEventListener('mousemove', handleMove);
      stopPointer();
      window.echoApi.overlay.setPointerOverEmpty(false);
    };
  }, [isActive]);
}

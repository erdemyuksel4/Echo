import React, { useRef } from 'react';
import {
  columnWidth,
  PANEL_GAP,
  SLOTS,
  THREAD_WIDTH,
  type DropSide,
  type SlotId,
  type SlotSize,
} from '@echo/shared';
import { markResizing } from '../../services/resizing';
import { useLayoutStore } from '../../stores/useLayoutStore';

const DROP_LINE: Record<DropSide, string> = {
  left: '-left-2 inset-y-0 w-1',
  right: '-right-2 inset-y-0 w-1',
  top: 'inset-x-0 -top-2 h-1',
  bottom: 'inset-x-0 -bottom-2 h-1',
};

/** Free space on both sides: the row is centered, so an edge moves only half as far as the size. */
function hasFreeSpace(row: HTMLElement): boolean {
  const first = row.firstElementChild?.getBoundingClientRect();
  return first !== undefined && first.left - row.getBoundingClientRect().left > 1;
}

/** Changes the size of a panel by its right or bottom edge. */
const ResizeHandle: React.FC<{ id: SlotId; edge: 'width' | 'height'; beside?: number }> = ({
  id,
  edge,
  beside = 0,
}) => {
  const { resize, resizeByEdge } = useLayoutStore.getState();
  const isHeld = useRef(false);
  const isWidth = edge === 'width';

  const follow = (event: React.PointerEvent<HTMLElement>): void => {
    const slot = event.currentTarget.parentElement;
    const row = slot?.closest<HTMLElement>('[data-panel-row]');
    if (!isHeld.current || !slot || !row) return;
    markResizing(window);
    const { width, height, right, bottom } = slot.getBoundingClientRect();
    // Measured against the real edge every time, so the panel stays under the pointer.
    if (isWidth) {
      const distance = (event.clientX - right) * (hasFreeSpace(row) ? 2 : 1);
      resizeByEdge(id, 'width', width + distance - beside, width - beside);
    } else {
      resizeByEdge(id, 'height', height + event.clientY - bottom, width);
    }
  };

  return (
    <div
      data-resize={`${id}-${edge}`}
      title={isWidth ? 'Genişliği değiştir' : 'Yüksekliği değiştir'}
      className={`absolute z-20 touch-none rounded-full transition-colors hover:bg-accent-hi/70 active:bg-accent-hi ${
        isWidth
          ? '-right-[9px] inset-y-6 w-1.5 cursor-ew-resize'
          : '-bottom-[9px] inset-x-6 h-1.5 cursor-ns-resize'
      }`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        isHeld.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={follow}
      onPointerUp={() => (isHeld.current = false)}
      onLostPointerCapture={() => (isHeld.current = false)}
      onDoubleClick={() =>
        resize(id, { mode: 'flex', ...(isWidth ? { width: SLOTS[id].width } : { height: null }) })
      }
    />
  );
};

function slotStyle(id: SlotId, { mode, height }: SlotSize): React.CSSProperties {
  if (mode === 'fill') return { flex: '1 1 0', minHeight: 0, maxHeight: SLOTS[id].maxHeight };
  if (mode === 'flex' && height !== null) return { flex: `0 1 ${height}px`, minHeight: 0 };
  return { flex: '0 1 auto', minHeight: 0 };
}

/** The panels of the main window in the order and sizes the person chose. */
export const PanelLayoutView: React.FC<{
  panels: Partial<Record<SlotId, React.ReactNode>>;
  hasThread: boolean;
}> = ({ panels, hasThread }) => {
  const besideMain = hasThread ? THREAD_WIDTH + PANEL_GAP : 0;
  const { layout, drag } = useLayoutStore();
  const columns = layout.columns
    .map((column) => column.filter((id) => panels[id]))
    .filter((column) => column.length > 0);

  return (
    <div
      data-empty
      data-panel-row
      className="flex min-h-0 flex-1 items-stretch justify-center gap-3"
    >
      {columns.map((column) => {
        const { grows, shrinks, width, min, max } = columnWidth(layout, column, besideMain);
        return (
          <div
            key={column.join()}
            data-empty
            className="flex flex-col gap-3"
            style={{
              flex: `${grows ? 1 : 0} ${shrinks ? 1 : 0} ${width}px`,
              // The chat gives way first when the screen is too small for everything.
              minWidth: column.includes('main') ? 0 : min,
              maxWidth: max,
            }}
          >
            {column.map((id) => {
              const size = layout.sizes[id];
              const isFull = size.mode === 'fill' || (size.mode === 'flex' && size.height !== null);
              return (
                <div
                  key={id}
                  data-slot={id}
                  data-full={isFull || undefined}
                  className={`layout-slot ${drag?.id === id ? 'opacity-40' : ''}`}
                  style={slotStyle(id, size)}
                >
                  {panels[id]}
                  <ResizeHandle id={id} edge="width" beside={id === 'main' ? besideMain : 0} />
                  <ResizeHandle id={id} edge="height" />
                  {drag?.target?.id === id && (
                    <div
                      data-drop-line={drag.target.side}
                      className={`pointer-events-none absolute z-30 rounded-full bg-accent-hi ${DROP_LINE[drag.target.side]}`}
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

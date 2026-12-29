import React, { useContext, useRef } from 'react';
import { ExternalLink, LayoutGrid, PanelTop, RotateCcw, Settings } from 'lucide-react';
import { PANEL_SIZE_MODES, PANEL_WINDOWS, slotOfPanel, type PanelId } from '@echo/shared';
import { useHostWindow } from '../../hooks/useHostWindow';
import { FlyoutContext } from '../../hooks/usePanelForm';
import { togglePanel } from '../../services/panelWindows';
import { dropTargetAt, SIZE_MODE_LABELS } from '../../services/panelLayout';
import { useLayoutStore } from '../../stores/useLayoutStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { openMenu } from '../../stores/useMenuStore';
import type { MenuItems } from '../ui/ContextMenu';

/** Smaller movements belong to a click, so a double-click never shifts the window. */
const DRAG_THRESHOLD = 4;
/** Windows moves the window itself, so it follows the pointer even while the page is busy. */
const NATIVE_DRAG = navigator.userAgent.includes('Windows') ? '[-webkit-app-region:drag]' : '';

export function panelMenuItems(id: PanelId, isDetached: boolean): MenuItems {
  const { clickThrough, openSettings } = useOverlayStore.getState();
  const { layout, resize, reset } = useLayoutStore.getState();
  const slot = isDetached ? null : slotOfPanel(id);
  return [
    {
      label: isDetached ? 'Yerine tak' : 'Ayrı pencereye al',
      icon: isDetached ? PanelTop : ExternalLink,
      onSelect: () => togglePanel(id),
    },
    isDetached && {
      label: 'Konumu sıfırla',
      icon: RotateCcw,
      onSelect: () => void window.echoApi.panel.resetPlace(id),
    },
    { type: 'separator' },
    ...(slot
      ? PANEL_SIZE_MODES.map((mode) => ({
          label: `Boyut: ${SIZE_MODE_LABELS[mode]}`,
          isChecked: layout.sizes[slot].mode === mode,
          onSelect: () => resize(slot, { mode }),
        }))
      : []),
    slot && { label: 'Bütün düzeni sıfırla', icon: LayoutGrid, onSelect: reset },
    { type: 'separator' },
    {
      label: 'Arkaya tıklama',
      isChecked: clickThrough,
      onSelect: () => void window.echoApi.overlay.setClickThrough(!clickThrough),
    },
    { label: 'Ayarlar', icon: Settings, onSelect: () => openSettings('overlay') },
  ];
}

/**
 * A faint bar along the top edge of a panel. Double-click detaches the panel, or puts it back.
 * Dragging it moves the detached window, or the docked panel to another place in the layout.
 */
export const PanelDockStrip: React.FC<{ id: PanelId }> = ({ id }) => {
  const isDetached = useHostWindow() !== window;
  const isInFlyout = useContext(FlyoutContext);
  const start = useRef<{ x: number; y: number; isDragging: boolean } | null>(null);
  const title = isDetached
    ? 'Taşımak için sürükle, yerine takmak için çift tıkla'
    : 'Yerini değiştirmek için sürükle, ayrı pencereye almak için çift tıkla';
  const slot = slotOfPanel(id);
  const { setDrag, move } = useLayoutStore.getState();

  const endDrag = (): void => {
    const from = start.current;
    start.current = null;
    if (!from) return;
    if (isDetached) {
      window.echoApi.panel.dragEnd();
      return;
    }
    const { drag } = useLayoutStore.getState();
    setDrag(null);
    if (drag?.target) move(drag.id, drag.target);
  };

  // A panel that is only open for a moment has no place to move from.
  if (isInFlyout) return null;
  return (
    <>
      <button
        type="button"
        data-dock-strip={id}
        title={title}
        aria-label={`${PANEL_WINDOWS[id].title}: ${isDetached ? 'yerine tak' : 'ayrı pencereye al'}`}
        className={`absolute inset-x-0 top-0 z-20 touch-none bg-white/5 transition-colors hover:bg-white/15 ${
          // The window's resize edge covers the first few pixels, so the bar is taller there.
          isDetached
            ? `h-4 cursor-move ${NATIVE_DRAG}`
            : `h-2.5 ${slot ? 'cursor-grab' : 'cursor-default'}`
        }`}
        onDoubleClick={(event) => {
          event.stopPropagation();
          endDrag();
          togglePanel(id);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') togglePanel(id);
        }}
        onContextMenu={(event) =>
          openMenu(event, PANEL_WINDOWS[id].title, panelMenuItems(id, isDetached))
        }
        onPointerDown={(event) => {
          if (event.button !== 0 || (!isDetached && !slot)) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { x: event.screenX, y: event.screenY, isDragging: false };
          if (isDetached) window.echoApi.panel.dragStart(id);
        }}
        onPointerMove={(event) => {
          const from = start.current;
          if (!from) return;
          const distance = Math.hypot(event.screenX - from.x, event.screenY - from.y);
          if (distance >= DRAG_THRESHOLD) from.isDragging = true;
          if (!from.isDragging) return;
          if (isDetached) window.echoApi.panel.dragMove();
          else if (slot) {
            const point = { x: event.clientX, y: event.clientY };
            setDrag({ id: slot, target: dropTargetAt(slot, point) });
          }
        }}
        onPointerUp={endDrag}
        onLostPointerCapture={endDrag}
      />
      {isDetached && (
        <button
          type="button"
          title="Yerine tak"
          aria-label="Yerine tak"
          onClick={() => togglePanel(id)}
          className="absolute left-1/2 top-1.5 z-30 flex h-6 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-raised text-fg-soft transition-colors hover:bg-accent hover:text-white"
        >
          <PanelTop className="h-3.5 w-3.5" />
        </button>
      )}
    </>
  );
};

import React, { useRef } from 'react';
import { ExternalLink, PanelTop, RotateCcw, Settings } from 'lucide-react';
import { PANEL_WINDOWS, type PanelId } from '@echo/shared';
import { useHostWindow } from '../../hooks/useHostWindow';
import { togglePanel } from '../../services/panelWindows';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { openMenu } from '../../stores/useMenuStore';
import type { MenuItems } from '../ui/ContextMenu';

/** Smaller movements belong to a click, so a double-click never shifts the window. */
const DRAG_THRESHOLD = 4;
/** Windows moves the window itself, so it follows the pointer even while the page is busy. */
const NATIVE_DRAG = navigator.userAgent.includes('Windows') ? '[-webkit-app-region:drag]' : '';

export function panelMenuItems(id: PanelId, isDetached: boolean): MenuItems {
  const { clickThrough, openSettings } = useOverlayStore.getState();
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
    {
      label: 'Arkaya tıklama',
      isChecked: clickThrough,
      onSelect: () => void window.echoApi.overlay.setClickThrough(!clickThrough),
    },
    { label: 'Ayarlar', icon: Settings, onSelect: () => openSettings('overlay') },
  ];
}

/**
 * A faint bar along the top edge of a panel. Double-click detaches the panel, or puts it back,
 * and dragging it moves the detached window.
 */
export const PanelDockStrip: React.FC<{ id: PanelId }> = ({ id }) => {
  const isDetached = useHostWindow() !== window;
  const start = useRef<{ x: number; y: number; isDragging: boolean } | null>(null);
  const title = isDetached
    ? 'Taşımak için sürükle, yerine takmak için çift tıkla'
    : 'Ayrı pencereye almak için çift tıkla';

  const endDrag = (): void => {
    if (start.current) window.echoApi.panel.dragEnd();
    start.current = null;
  };

  return (
    <button
      type="button"
      data-dock-strip={id}
      title={title}
      aria-label={`${PANEL_WINDOWS[id].title}: ${isDetached ? 'yerine tak' : 'ayrı pencereye al'}`}
      className={`absolute inset-x-0 top-0 z-20 touch-none bg-white/5 transition-colors hover:bg-white/15 ${
        // The window's resize edge covers the first few pixels, so the bar is taller there.
        isDetached ? `h-4 cursor-move ${NATIVE_DRAG}` : 'h-2.5 cursor-default'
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
        if (!isDetached || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.screenX, y: event.screenY, isDragging: false };
        window.echoApi.panel.dragStart(id);
      }}
      onPointerMove={(event) => {
        const from = start.current;
        if (!from) return;
        const distance = Math.hypot(event.screenX - from.x, event.screenY - from.y);
        if (distance >= DRAG_THRESHOLD) from.isDragging = true;
        if (from.isDragging) window.echoApi.panel.dragMove();
      }}
      onPointerUp={endDrag}
      onLostPointerCapture={endDrag}
    />
  );
};

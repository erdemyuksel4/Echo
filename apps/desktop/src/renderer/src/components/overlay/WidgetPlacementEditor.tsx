import React, { useLayoutEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { computeWidgetBounds, placementFromDrop, type OverlayPlacement } from '@echo/shared';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { setAlertSetting } from '../../stores/useAlertSettingsStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { OverlayWidget } from './OverlayWidget';

const KEYBOARD_STEP = 0.05;

/** Full-screen mode for dragging the widget to where it should sit during games. */
export const WidgetPlacementEditor: React.FC = () => {
  const { placement, setPlacingWidget } = useOverlayStore();
  const boxRef = useRef<HTMLDivElement>(null);
  const grabRef = useRef({ x: 0, y: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);

  useEscapeClose(true, () => setPlacingWidget(false));

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (box) setSize({ width: box.offsetWidth, height: box.offsetHeight });
  }, [placement.edge]);

  const area = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  const rest = computeWidgetBounds(placement, size, area);
  const position = drag ?? rest;

  const save = (next: OverlayPlacement): void => {
    useOverlayStore.setState({ placement: next });
    void window.echoApi?.overlay.setPlacement(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    const clamp = (y: number): number => Math.min(1, Math.max(0, y));
    if (e.key === 'ArrowLeft') save({ ...placement, edge: 'left' });
    else if (e.key === 'ArrowRight') save({ ...placement, edge: 'right' });
    else if (e.key === 'ArrowUp') save({ ...placement, y: clamp(placement.y - KEYBOARD_STEP) });
    else if (e.key === 'ArrowDown') save({ ...placement, y: clamp(placement.y + KEYBOARD_STEP) });
    else return;
    e.preventDefault();
  };

  return (
    <div className="fixed inset-0">
      <div
        ref={boxRef}
        role="button"
        tabIndex={0}
        aria-label="Widget konumu. Sürükle veya ok tuşlarını kullan."
        onKeyDown={handleKeyDown}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          grabRef.current = { x: e.clientX - rest.x, y: e.clientY - rest.y };
          setDrag({ x: rest.x, y: rest.y });
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          setDrag({ x: e.clientX - grabRef.current.x, y: e.clientY - grabRef.current.y });
        }}
        onPointerUp={() => {
          if (!drag) return;
          save(placementFromDrop({ ...drag, width: size.width }, area));
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        className="absolute cursor-grab touch-none rounded-3xl outline-dashed outline-2 outline-offset-4 outline-accent-soft active:cursor-grabbing"
        style={{ left: position.x, top: position.y }}
      >
        <OverlayWidget isPreview />
      </div>

      <div className="panel absolute left-1/2 top-1/2 w-[360px] -translate-x-1/2 -translate-y-1/2 p-6 text-center">
        <GripVertical className="mx-auto mb-2 h-6 w-6 text-accent-soft" />
        <h2 className="text-lg font-semibold text-white">Widget&apos;ı yerine sürükle</h2>
        <p className="mb-5 mt-1 text-xs text-fg-mute">
          Bıraktığında ekranın en yakın kenarına yapışır. Oyundayken tam burada durur.
        </p>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            className="pill-quiet"
            onClick={() => {
              setAlertSetting('widget', false);
              setPlacingWidget(false);
            }}
          >
            Widget&apos;ı kapat
          </button>
          <button
            type="button"
            className="pill-primary"
            onClick={() => {
              setAlertSetting('widget', true);
              setPlacingWidget(false);
            }}
          >
            Bitti
          </button>
        </div>
      </div>
    </div>
  );
};

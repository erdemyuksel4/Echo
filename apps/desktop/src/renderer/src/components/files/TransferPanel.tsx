import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useOutsideClose } from '../../hooks/useOutsideClose';
import { useChatStore } from '../../stores/useChatStore';
import { useOverlayStore } from '../../stores/useOverlayStore';
import { useFileStore } from '../../stores/useFileStore';
import { setTransferPanel, useTransferPanelStore } from '../../stores/useTransferPanelStore';
import { TransferList } from './TransferList';

const WIDTH = 380;
const MARGIN = 16;
const GAP = 8;
/** Under a chat that lies low on the screen it still has to be readable. */
const MIN_HEIGHT = 260;

interface Place {
  top: number;
  right: number;
  maxHeight: number;
}

function placeUnder(anchor: HTMLElement | null): Place {
  const host = anchor?.ownerDocument.defaultView ?? window;
  const box = anchor?.getBoundingClientRect();
  const lowest = Math.max(MARGIN, host.innerHeight - MIN_HEIGHT - MARGIN);
  const top = Math.min(box ? box.bottom + GAP : MARGIN, lowest);
  const right = box ? host.innerWidth - box.right : MARGIN;
  return {
    top,
    right: Math.max(MARGIN, Math.min(right, host.innerWidth - WIDTH - MARGIN)),
    maxHeight: Math.min(host.innerHeight * 0.65, host.innerHeight - top - MARGIN),
  };
}

/** Hangs from the button in the chat's corner, over the panels, so that it never moves them. */
export const TransferPanel: React.FC = () => {
  const { mode, anchor } = useTransferPanelStore();
  const groupId = useChatStore((s) => s.activeGroupId);
  const group = useChatStore((s) => s.groups.find((g) => g.id === s.activeGroupId));
  const waiting = useFileStore((s) => s.requests.length);
  const [place, setPlace] = useState<Place>(() => placeUnder(null));
  const isOpen = mode !== 'closed';

  const panelRef = useRef<HTMLElement | null>(null);
  const close = (): void => setTransferPanel('closed');
  useEscapeClose(isOpen, close);
  useOutsideClose(panelRef, isOpen, close, '[data-opens-files]');

  useEffect(() => {
    if (mode === 'auto' && waiting === 0) setTransferPanel('closed');
  }, [mode, waiting]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const host = anchor?.ownerDocument.defaultView ?? window;
    const update = (): void => setPlace(placeUnder(anchor));
    update();
    host.addEventListener('resize', update);
    return () => host.removeEventListener('resize', update);
  }, [isOpen, anchor]);

  if (!isOpen) return null;
  return createPortal(
    <aside
      ref={panelRef}
      aria-label="Dosyalar"
      style={{ ...place, width: WIDTH }}
      className="panel fixed z-40 flex max-w-[calc(100vw-2rem)] flex-col shadow-panel"
    >
      <div className="panel-header">
        <div className="min-w-0">
          <h2 className="panel-title">Dosyalar</h2>
          {group && <p className="truncate text-xs text-fg-mute">{group.name}</p>}
        </div>
        <button
          type="button"
          className="pill-quiet shrink-0"
          onClick={() => {
            close();
            useOverlayStore.getState().openSettings('files');
          }}
        >
          Tüm dosyalar
        </button>
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto p-4">
        <TransferList groupId={groupId} />
      </div>
    </aside>,
    // The chat may be in a window of its own.
    anchor?.ownerDocument.body ?? document.body,
  );
};

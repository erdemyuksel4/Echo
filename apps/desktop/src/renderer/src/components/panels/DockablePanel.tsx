import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { PanelId } from '@echo/shared';
import { HostWindowContext } from '../../hooks/useHostWindow';
import { handlePanelWindowKeyDown } from '../../services/panelWindows';
import { listenForMenus } from '../../services/menus/fallbackMenu';
import { usePanelWindowStore } from '../../stores/usePanelWindowStore';

interface Props {
  id: PanelId;
  children: React.ReactNode;
}

/** Draws a panel in its own window while it is detached. PanelLayoutView draws the docked ones. */
export const DockablePanel: React.FC<Props> = ({ id, children }) => {
  const host = usePanelWindowStore((s) => s.hosts[id]);

  useEffect(() => {
    if (!host) return;
    // On the document: listeners on a window opened just now are dropped while it loads.
    const { document: hostDocument } = host;
    hostDocument.addEventListener('keydown', handlePanelWindowKeyDown);
    const stopMenus = listenForMenus(host);
    return () => {
      hostDocument.removeEventListener('keydown', handlePanelWindowKeyDown);
      stopMenus();
    };
  }, [host]);

  if (!host) return null;
  return createPortal(
    <HostWindowContext.Provider value={host}>
      <div className="panel-window-root">{children}</div>
    </HostWindowContext.Provider>,
    host.document.body,
  );
};

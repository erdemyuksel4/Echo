import React from 'react';
import { createPortal } from 'react-dom';
import { HostWindowContext } from '../../hooks/useHostWindow';
import { closeMenu, useMenuStore } from '../../stores/useMenuStore';
import { ContextMenu } from './ContextMenu';

/** Draws the open right-click menu and the last confirmation in the window they belong to. */
export const ContextMenuHost: React.FC = () => {
  const { menu, toast } = useMenuStore();
  return (
    <>
      {menu && !menu.host.closed && (
        <HostWindowContext.Provider key={menu.id} value={menu.host}>
          <ContextMenu
            title={menu.title}
            position={menu.position}
            items={menu.items}
            onClose={closeMenu}
          />
        </HostWindowContext.Provider>
      )}
      {toast &&
        !toast.host.closed &&
        createPortal(
          <div
            role="status"
            className="fixed bottom-6 left-1/2 z-[110] max-w-[90%] -translate-x-1/2 truncate rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white shadow-panel"
          >
            {toast.text}
          </div>,
          toast.host.document.fullscreenElement ?? toast.host.document.body,
        )}
    </>
  );
};

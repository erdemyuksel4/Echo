import React, { useState, useEffect } from 'react';
import { Inbox, Plus, Trash2, X } from 'lucide-react';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useDmStore } from '../stores/useDmStore';
import { useOverlayStore } from '../stores/useOverlayStore';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { wsService } from '../services/websocket';
import { DeleteGroupModal } from './DeleteGroupModal';
import { Avatar } from './ui/Avatar';

interface Props {
  onOpenCreateModal: () => void;
}

export const Sidebar: React.FC<Props> = ({ onOpenCreateModal }) => {
  const { identity } = useAuthStore();
  const hotkey = useOverlayStore((s) => s.hotkey);
  const { groups, activeGroupId, activeGroupMeta, setActiveGroup } = useChatStore();
  const [contextMenu, setContextMenu] = useState<{
    groupId: string;
    groupName: string;
    x: number;
    y: number;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    groupId: string;
    groupName: string;
    isOwner: boolean;
  } | null>(null);

  useEscapeClose(contextMenu !== null, () => setContextMenu(null));

  useEffect(() => {
    const handleOutsideClick = () => setContextMenu(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  const handleSelectGroup = (groupId: string) => {
    useDmStore.getState().setActivePeer(null);
    setActiveGroup(groupId);
    wsService.connect(groupId);
  };

  return (
    <div className="panel flex max-h-full w-[76px] shrink-0 select-none flex-col items-center gap-3 py-3.5">
      {/* Home / Echo Icon */}
      <button
        onClick={() => {
          useDmStore.getState().setActivePeer(null);
          setActiveGroup(null);
        }}
        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors ${
          activeGroupId === null
            ? 'bg-accent text-white'
            : 'bg-card text-fg-soft hover:bg-raised hover:text-white'
        }`}
        title="Gelen kutusu"
      >
        <Inbox className="h-6 w-6" />
      </button>

      {/* Group List */}
      <div className="flex min-h-0 w-full flex-auto flex-col items-center gap-3 overflow-y-auto overflow-x-hidden py-1">
        {groups.map((group) => {
          const isActive = activeGroupId === group.id;

          return (
            <button
              key={group.id}
              onClick={() => handleSelectGroup(group.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setContextMenu({
                  groupId: group.id,
                  groupName: group.name,
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
              className={`shrink-0 rounded-[15px] transition-transform hover:scale-105 ${
                isActive ? 'ring-[3px] ring-white' : ''
              }`}
              title={group.name}
              aria-label={group.name}
            >
              <Avatar id={group.id} name={group.name} size={48} shape="squircle" />
            </button>
          );
        })}

        {/* Add / Join Group Button */}
        <button
          onClick={onOpenCreateModal}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-card text-emerald-400 transition-colors hover:bg-raised"
          title="Grup Ekle veya Katıl"
        >
          <Plus className="h-6 w-6" />
        </button>
      </div>

      <button
        type="button"
        className="icon-button"
        title={`Kapat (${hotkey})`}
        onClick={() => void window.echoApi.overlay.close()}
      >
        <X className="h-[18px] w-[18px]" />
      </button>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="fixed z-50 min-w-[160px] rounded-2xl bg-ink p-2 shadow-panel"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2 py-1 text-[12px] font-semibold text-fg-mute truncate max-w-[160px] border-b border-line mb-1">
            {contextMenu.groupName}
          </div>
          {(() => {
            const targetGroup = groups.find((g) => g.id === contextMenu.groupId);
            const isOwner =
              targetGroup?.ownerId === identity?.userId ||
              (activeGroupId === contextMenu.groupId &&
                activeGroupMeta?.ownerId === identity?.userId);

            return (
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget({
                    groupId: contextMenu.groupId,
                    groupName: contextMenu.groupName,
                    isOwner: !!isOwner,
                  });
                  setContextMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-xs transition font-medium ${
                  isOwner
                    ? 'text-rose-400 hover:bg-rose-500/20'
                    : 'text-amber-400 hover:bg-amber-500/20'
                }`}
              >
                <span>{isOwner ? 'Grubu Sil' : 'Gruptan Ayrıl'}</span>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            );
          })()}
        </div>
      )}

      {/* Delete Group Confirmation Modal */}
      {deleteTarget && (
        <DeleteGroupModal
          isOpen={!!deleteTarget}
          onClose={() => setDeleteTarget(null)}
          groupId={deleteTarget.groupId}
          groupName={deleteTarget.groupName}
          isOwner={deleteTarget.isOwner}
        />
      )}
    </div>
  );
};

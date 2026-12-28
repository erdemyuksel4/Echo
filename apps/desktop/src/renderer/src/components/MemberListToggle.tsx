import React from 'react';
import { Users } from 'lucide-react';
import { dockPanel } from '../services/panelWindows';
import { useIsPanelDetached } from '../stores/usePanelWindowStore';
import { useOverlayStore } from '../stores/useOverlayStore';

export const MemberListToggle: React.FC = () => {
  const { isMemberListOpen, toggleMemberList } = useOverlayStore();
  const isDetached = useIsPanelDetached('members');
  const isShown = isMemberListOpen || isDetached;
  return (
    <button
      type="button"
      className="icon-button"
      title={isShown ? 'Üyeleri gizle' : 'Üyeleri göster'}
      aria-pressed={isShown}
      onClick={() => {
        if (isDetached) dockPanel('members');
        if (!isDetached || isMemberListOpen) toggleMemberList();
      }}
    >
      <Users className="h-[18px] w-[18px]" />
    </button>
  );
};

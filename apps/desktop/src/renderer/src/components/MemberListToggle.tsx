import React from 'react';
import { Users } from 'lucide-react';
import { useOverlayStore } from '../stores/useOverlayStore';

export const MemberListToggle: React.FC = () => {
  const { isMemberListOpen, toggleMemberList } = useOverlayStore();
  return (
    <button
      type="button"
      className="icon-button"
      title={isMemberListOpen ? 'Üyeleri gizle' : 'Üyeleri göster'}
      aria-pressed={isMemberListOpen}
      onClick={toggleMemberList}
    >
      <Users className="h-[18px] w-[18px]" />
    </button>
  );
};

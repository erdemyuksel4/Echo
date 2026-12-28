import React from 'react';
import { closeDialog, useDialogStore } from '../stores/useDialogStore';
import { DeleteChannelDialog, RenameChannelDialog } from './ChannelDialogs';
import { ConfirmDialog } from './ConfirmDialog';
import { CreateOrJoinModal } from './CreateOrJoinModal';
import { DeleteConversationDialog } from './DeleteConversationDialog';
import { DeleteGroupModal } from './DeleteGroupModal';
import { GroupSettingsDialog } from './GroupSettingsDialog';
import { GroupPhotoDialog } from './GroupPhotoDialog';
import { SoundEffectsDialog } from './SoundEffectsDialog';
import { ScreenSourcePickerModal } from './ScreenSourcePickerModal';
import { VolumeDialog } from './VolumeDialog';

/** The dialog that is open, always drawn in the main window. */
export const AppDialogs: React.FC = () => {
  const dialog = useDialogStore((s) => s.dialog);
  switch (dialog?.type) {
    case 'addGroup':
      return <CreateOrJoinModal isOpen onClose={closeDialog} />;
    case 'leaveGroup':
      return (
        <DeleteGroupModal
          isOpen
          onClose={closeDialog}
          groupId={dialog.groupId}
          groupName={dialog.groupName}
          isOwner={dialog.isOwner}
        />
      );
    case 'renameChannel':
      return <RenameChannelDialog channel={dialog.channel} onClose={closeDialog} />;
    case 'deleteChannel':
      return <DeleteChannelDialog channel={dialog.channel} onClose={closeDialog} />;
    case 'groupPhoto':
      return (
        <GroupPhotoDialog
          groupId={dialog.groupId}
          groupName={dialog.groupName}
          onClose={closeDialog}
        />
      );
    case 'deleteConversation':
      return (
        <DeleteConversationDialog
          peerId={dialog.peerId}
          peerName={dialog.peerName}
          onClose={closeDialog}
        />
      );
    case 'confirm':
      return <ConfirmDialog {...dialog} onClose={closeDialog} />;
    case 'groupSettings':
      return (
        <GroupSettingsDialog
          groupId={dialog.groupId}
          groupName={dialog.groupName}
          onClose={closeDialog}
        />
      );
    case 'effects':
      return <SoundEffectsDialog onClose={closeDialog} />;
    case 'volumes':
      return <VolumeDialog onClose={closeDialog} />;
    case 'shareScreen':
      return <ScreenSourcePickerModal isOpen onClose={closeDialog} />;
    default:
      return null;
  }
};

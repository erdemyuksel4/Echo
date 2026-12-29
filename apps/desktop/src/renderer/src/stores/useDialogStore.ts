import { create } from 'zustand';
import type { Channel } from '@echo/shared';
import { checkMay } from '../services/permissions';
import { useOverlayStore } from './useOverlayStore';
import { useVoiceStore } from './useVoiceStore';

export interface Confirmation {
  title: string;
  text: string;
  /** What the button says. */
  action: string;
  /** Resolves to false when it could not be done. */
  onConfirm: () => Promise<boolean>;
}

export type Dialog =
  | ({ type: 'confirm' } & Confirmation)
  | { type: 'addGroup' }
  | { type: 'leaveGroup'; groupId: string; groupName: string; isOwner: boolean }
  | { type: 'renameChannel'; channel: Channel }
  | { type: 'deleteChannel'; channel: Channel }
  | { type: 'groupPhoto'; groupId: string; groupName: string }
  | { type: 'groupSettings'; groupId: string; groupName: string }
  | { type: 'volumes' }
  | { type: 'effects' }
  | { type: 'deleteConversation'; peerId: string; peerName: string }
  | { type: 'shareScreen' };

export const useDialogStore = create<{ dialog: Dialog | null }>(() => ({ dialog: null }));

/** Dialogs need room, so they open in the main window even when a detached panel asks. */
export function openDialog(dialog: Dialog): void {
  if (
    dialog.type === 'shareScreen' &&
    !checkMay(
      useVoiceStore.getState().currentGroupId,
      'shareScreen',
      'Bu grupta yayın açma yetkin yok.',
    )
  ) {
    return;
  }
  useDialogStore.setState({ dialog });
  if (useOverlayStore.getState().mode !== 'open') void window.echoApi.overlay.open();
}

export const closeDialog = (): void => useDialogStore.setState({ dialog: null });

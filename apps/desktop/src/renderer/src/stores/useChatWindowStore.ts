import { create } from 'zustand';
import { isOverlayOpen } from './useOverlayStore';
import { isPanelDetached } from './usePanelWindowStore';

interface ChatWindowState {
  /** Channel or peer shown in the detached chat window. */
  conversationId: string | null;
  /** Unsent text per channel or peer, kept when the chat moves between windows. */
  drafts: Record<string, string>;
  setConversation: (conversationId: string | null) => void;
  setDraft: (conversationId: string, text: string) => void;
}

export const useChatWindowStore = create<ChatWindowState>((set) => ({
  conversationId: null,
  drafts: {},
  setConversation: (conversationId) => set({ conversationId }),
  setDraft: (conversationId, text) =>
    set((state) => ({ drafts: { ...state.drafts, [conversationId]: text } })),
}));

/** Messages only count as read while their conversation is on screen. */
export function isConversationVisible(conversationId: string, isSelected: boolean): boolean {
  return isPanelDetached('chat')
    ? useChatWindowStore.getState().conversationId === conversationId
    : isSelected && isOverlayOpen();
}

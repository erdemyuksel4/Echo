import { create } from 'zustand';
import { isOverlayOpen } from './useOverlayStore';

interface ChatWindowState {
  /** The detached chat window, or null while the chat is one of the panels. */
  host: Window | null;
  /** Channel or peer shown in the detached window. */
  conversationId: string | null;
  /** Unsent text per channel or peer, kept when the chat moves between windows. */
  drafts: Record<string, string>;
  setConversation: (conversationId: string | null) => void;
  setDraft: (conversationId: string, text: string) => void;
}

export const useChatWindowStore = create<ChatWindowState>((set) => ({
  host: null,
  conversationId: null,
  drafts: {},
  setConversation: (conversationId) => set({ conversationId }),
  setDraft: (conversationId, text) =>
    set((state) => ({ drafts: { ...state.drafts, [conversationId]: text } })),
}));

/** Messages only count as read while their conversation is on screen. */
export function isConversationVisible(conversationId: string, isSelected: boolean): boolean {
  const { host, conversationId: detachedId } = useChatWindowStore.getState();
  return host ? detachedId === conversationId : isSelected && isOverlayOpen();
}

import { create } from 'zustand';
import type { Attachment, PollDraft } from '@echo/shared';

/** A written message that the server has not confirmed yet. */
export interface OutgoingMessage {
  /** Our own id. The server answers with it and recognises a repeated message by it. */
  id: string;
  /** The group it goes to, or null for a direct message. */
  groupId: string | null;
  /** Channel or person. */
  conversationId: string;
  threadId: string | null;
  content: string;
  replyTo: string | null;
  /** The start of the message this one answers. */
  quote?: string;
  attachments: Attachment[];
  poll?: PollDraft;
  createdAt: number;
  status: 'sending' | 'failed';
  note?: string;
}

export const useOutboxStore = create<{ messages: OutgoingMessage[] }>(() => ({ messages: [] }));

export const findOutgoing = (id: string): OutgoingMessage | undefined =>
  useOutboxStore.getState().messages.find((m) => m.id === id);

export function changeOutgoing(id: string, change: Partial<OutgoingMessage>): void {
  useOutboxStore.setState(({ messages }) => ({
    messages: messages.map((m) => (m.id === id ? { ...m, ...change } : m)),
  }));
}

export function dropOutgoing(id: string): void {
  useOutboxStore.setState(({ messages }) => ({ messages: messages.filter((m) => m.id !== id) }));
}

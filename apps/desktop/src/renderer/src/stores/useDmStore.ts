import { create } from 'zustand';
import { isMuted } from './useMuteStore';
import { isConversationVisible } from './useChatWindowStore';
import { byTime, mergeHistory, type DmMessage, type DmThread } from '@echo/shared';
import { without } from '../services/records';
import { soundService } from '../services/sound';

export interface ActivePeer {
  peerId: string;
  peerName: string;
  peerColor: string;
}

interface DmState {
  threads: DmThread[];
  messages: Record<string, DmMessage[]>; // peerId -> DmMessage[]
  /** The server's list has arrived, so somebody missing from it is not a friend. */
  hasLoadedThreads: boolean;
  activePeer: ActivePeer | null;
  hasMoreHistory: Record<string, boolean>;
  historyVersions: Record<string, number>; // peerId -> number of history answers received

  setThreads: (threads: DmThread[]) => void;
  removeThread: (peerId: string) => void;
  setActivePeer: (peer: ActivePeer | null) => void;
  addMessage: (msg: DmMessage, myUserId: string) => void;
  mergeHistory: (peerId: string, msgs: DmMessage[], hasMore: boolean) => void;
  markThreadRead: (peerId: string) => void;
  clearUnread: (peerId: string) => void;
}

export const useDmStore = create<DmState>((set) => ({
  threads: [],
  hasLoadedThreads: false,
  messages: {},
  activePeer: null,
  hasMoreHistory: {},
  historyVersions: {},

  setThreads: (threads) => set({ threads, hasLoadedThreads: true }),

  removeThread: (peerId) =>
    set((state) => ({
      threads: state.threads.filter((t) => t.peerId !== peerId),
      messages: without(state.messages, peerId),
      hasMoreHistory: without(state.hasMoreHistory, peerId),
      activePeer: state.activePeer?.peerId === peerId ? null : state.activePeer,
    })),

  setActivePeer: (peer) =>
    set((state) => {
      if (!peer) return { activePeer: null };
      // Also clear unread for this peer
      const updatedThreads = state.threads.map((t) =>
        t.peerId === peer.peerId ? { ...t, unreadCount: 0 } : t,
      );
      return { activePeer: peer, threads: updatedThreads };
    }),

  addMessage: (msg, myUserId) =>
    set((state) => {
      const isOutgoing = msg.fromUserId === myUserId;
      const peerId = isOutgoing ? msg.toUserId : msg.fromUserId;
      // Our own message says nothing about the other person, so what we know of them stays.
      const known =
        state.threads.find((t) => t.peerId === peerId) ??
        (state.activePeer?.peerId === peerId ? state.activePeer : null);
      const peerName = isOutgoing ? (known?.peerName ?? 'Kullanıcı') : msg.fromName;
      const peerColor = isOutgoing ? (known?.peerColor ?? '#6366f1') : msg.fromColor;

      // Update message list
      const existing = state.messages[peerId] ?? [];
      if (existing.some((m) => m.id === msg.id)) return state;
      const updatedMessages = [...existing, msg];

      // Update threads list
      const isCurrentlyActive = isConversationVisible(peerId, state.activePeer?.peerId === peerId);
      const existingThreadIdx = state.threads.findIndex((t) => t.peerId === peerId);
      const newUnread = !isOutgoing && !isCurrentlyActive ? 1 : 0;

      let updatedThreads: DmThread[];
      if (existingThreadIdx !== -1) {
        const currentThread = state.threads[existingThreadIdx]!;
        const updatedThread: DmThread = {
          ...currentThread,
          peerName: peerName || currentThread.peerName,
          peerColor: peerColor || currentThread.peerColor,
          lastMessageAt: msg.createdAt,
          lastMessagePreview: msg.content.slice(0, 80),
          unreadCount: isCurrentlyActive || isOutgoing ? 0 : currentThread.unreadCount + newUnread,
        };
        const rest = state.threads.filter((_, i) => i !== existingThreadIdx);
        updatedThreads = [updatedThread, ...rest];
      } else {
        const newThread: DmThread = {
          peerId,
          peerName,
          peerColor,
          lastMessageAt: msg.createdAt,
          lastMessagePreview: msg.content.slice(0, 80),
          unreadCount: isCurrentlyActive ? 0 : newUnread,
        };
        updatedThreads = [newThread, ...state.threads];
      }

      // Audio notification if incoming
      if (!isOutgoing && !isCurrentlyActive && !isMuted(peerId)) {
        soundService.playNotification();
        void window.echoApi?.showNotification({
          title: `DM: ${peerName}`,
          body: msg.content,
        });
      }

      return {
        messages: {
          ...state.messages,
          [peerId]: updatedMessages,
        },
        threads: updatedThreads,
      };
    }),

  mergeHistory: (peerId, msgs, hasMore) =>
    set((state) => {
      const known = state.messages[peerId] ?? [];
      const { messages: merged, hasOlder } = mergeHistory(known, msgs, hasMore, byTime);
      return {
        messages: { ...state.messages, [peerId]: merged },
        historyVersions: {
          ...state.historyVersions,
          [peerId]: (state.historyVersions[peerId] ?? 0) + 1,
        },
        ...(hasOlder === undefined
          ? {}
          : { hasMoreHistory: { ...state.hasMoreHistory, [peerId]: hasOlder } }),
      };
    }),

  markThreadRead: (peerId) =>
    set((state) => ({
      threads: state.threads.map((t) => (t.peerId === peerId ? { ...t, unreadCount: 0 } : t)),
    })),

  clearUnread: (peerId) =>
    set((state) => ({
      threads: state.threads.map((t) => (t.peerId === peerId ? { ...t, unreadCount: 0 } : t)),
    })),
}));

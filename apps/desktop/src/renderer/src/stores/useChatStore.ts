import { create } from 'zustand';
import { isConversationVisible } from './useChatWindowStore';
import {
  byId as byMessageId,
  isSealed,
  keepPollText,
  mergeHistory,
  type Channel,
  type GroupMember,
  type GroupMeta,
  type Message,
  Poll,
  PublicPresence,
} from '@echo/shared';
import { without } from '../services/records';

export interface GroupItem {
  id: string;
  name: string;
  ownerId?: string;
}

const loadInitialGroups = (): GroupItem[] => {
  try {
    const raw = localStorage.getItem('echo_groups');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    void e;
  }
  return [];
};

const loadInitialActiveGroupId = (): string | null => {
  try {
    return localStorage.getItem('echo_active_group_id');
  } catch (e) {
    void e;
  }
  return null;
};

interface GroupSnapshotCache {
  group: GroupMeta;
  channels: Channel[];
  members: GroupMember[];
  inviteCode?: string;
}

interface ChatState {
  groups: GroupItem[];
  activeGroupId: string | null;
  activeGroupMeta: GroupMeta | null;
  channels: Channel[];
  activeChannelId: string | null;
  members: GroupMember[];
  groupSnapshots: Record<string, GroupSnapshotCache>;
  messages: Record<string, Message[]>; // channelId -> Message[]
  hasOlderMessages: Record<string, boolean>; // channelId -> server has more history
  historyVersions: Record<string, number>; // channelId -> number of history answers received
  typingUsers: Record<string, string[]>; // channelId -> array of displayNames
  connectionStatus: 'disconnected' | 'connecting' | 'connected';
  replyingTo: Message | null;
  editingMessageId: string | null;
  unreadCounts: Record<string, number>; // channelId -> unread count
  threadMessages: Record<string, Message[]>; // threadId -> Message[]
  activeThreadMessage: Message | null;
  setActiveThreadMessage: (message: Message | null) => void;
  setThreadHistory: (threadId: string, messages: Message[]) => void;
  addThreadMessage: (threadId: string, message: Message) => void;

  setGroups: (groups: GroupItem[]) => void;
  addGroup: (group: GroupItem) => void;
  setActiveGroup: (groupId: string | null) => void;
  setSnapshot: (
    meta: GroupMeta,
    channels: Channel[],
    members: GroupMember[],
    inviteCode?: string,
  ) => void;
  setActiveChannel: (channelId: string | null) => void;
  setConnectionStatus: (status: 'disconnected' | 'connecting' | 'connected') => void;
  addMessage: (channelId: string, message: Message) => void;
  updateMessage: (
    channelId: string,
    messageId: string,
    content?: string,
    editedAt?: number | null,
    threadCount?: number,
    threadLastReplyAt?: number | null,
  ) => void;
  deleteMessage: (channelId: string, messageId: string) => void;
  /** Puts opened messages in the place of the same ones that could not be read before. */
  replaceLocked: (opened: Message[]) => void;
  updatePoll: (channelId: string, messageId: string, poll: Poll) => void;
  updateReactions: (
    channelId: string,
    messageId: string,
    reactions: Record<string, string[]>,
  ) => void;
  setReplyingTo: (message: Message | null) => void;
  setEditingMessageId: (id: string | null) => void;
  markChannelRead: (channelId: string) => void;
  setHistory: (channelId: string, messages: Message[], hasMore: boolean) => void;
  addChannel: (groupId: string, channel: Channel) => void;
  removeChannel: (groupId: string, channelId: string) => void;
  updateChannel: (groupId: string, channelId: string, name: string) => void;
  /** Channels in this order; ones that are not named come last. */
  orderChannels: (groupId: string, channelIds: string[]) => void;
  renameGroup: (groupId: string, name: string) => void;
  removeGroup: (groupId: string) => void;
  addMember: (groupId: string, member: GroupMember) => void;
  renameMember: (groupId: string, userId: string, displayName: string) => void;
  setMemberRoles: (groupId: string, memberRoles: Record<string, string[]>) => void;
  removeMember: (groupId: string, userId: string) => void;
  setMemberPresence: (groupId: string, userId: string, shown: PublicPresence) => void;
  setTypingUser: (channelId: string, displayName: string) => void;
  setInviteCode: (groupId: string, inviteCode: string) => void;
}

type GroupLists = Pick<GroupSnapshotCache, 'channels' | 'members'>;

/** Changes a group's lists in its cached snapshot, and on screen when that group is open. */
function patchGroupLists(
  state: ChatState,
  groupId: string,
  change: (lists: GroupLists) => Partial<GroupLists>,
): Partial<ChatState> {
  const isOpen = state.activeGroupId === groupId;
  const cached = state.groupSnapshots[groupId];
  const current = isOpen ? state : cached;
  if (!current) return state;
  const changed = change({ channels: current.channels, members: current.members });
  return {
    ...(isOpen ? changed : {}),
    ...(cached
      ? { groupSnapshots: { ...state.groupSnapshots, [groupId]: { ...cached, ...changed } } }
      : {}),
  };
}

/** The name of somebody in any of our groups, also one that is not open. */
export function memberNameIn(groupId: string, userId: string): string {
  const { activeGroupId, members, groupSnapshots } = useChatStore.getState();
  const list = groupId === activeGroupId ? members : groupSnapshots[groupId]?.members;
  return list?.find((m) => m.userId === userId)?.displayName ?? 'Bir üye';
}

export const useChatStore = create<ChatState>((set) => ({
  groups: loadInitialGroups(),
  activeGroupId: loadInitialActiveGroupId(),
  activeGroupMeta: null,
  channels: [],
  activeChannelId: null,
  members: [],
  groupSnapshots: {},
  messages: {},
  hasOlderMessages: {},
  historyVersions: {},
  typingUsers: {},
  connectionStatus: 'disconnected',
  replyingTo: null,
  editingMessageId: null,
  unreadCounts: {},
  threadMessages: {},
  activeThreadMessage: null,

  setActiveThreadMessage: (activeThreadMessage) => set({ activeThreadMessage }),

  setThreadHistory: (threadId, messages) =>
    set((state) => ({
      threadMessages: {
        ...state.threadMessages,
        [threadId]: messages,
      },
    })),

  addThreadMessage: (threadId, message) =>
    set((state) => {
      const list = state.threadMessages[threadId] ?? [];
      if (list.some((m) => m.id === message.id)) return state;
      return {
        threadMessages: {
          ...state.threadMessages,
          [threadId]: [...list, message],
        },
      };
    }),

  setGroups: (groups) => {
    try {
      localStorage.setItem('echo_groups', JSON.stringify(groups));
    } catch (e) {
      void e;
    }
    set({ groups });
  },

  addGroup: (group) =>
    set((state) => {
      const updated = state.groups.some((g) => g.id === group.id)
        ? state.groups.map((g) => (g.id === group.id ? { id: g.id, name: group.name } : g))
        : [...state.groups, group];
      try {
        localStorage.setItem('echo_groups', JSON.stringify(updated));
      } catch (e) {
        void e;
      }
      return { groups: updated };
    }),

  setActiveGroup: (activeGroupId) => {
    try {
      if (activeGroupId) {
        localStorage.setItem('echo_active_group_id', activeGroupId);
      } else {
        localStorage.removeItem('echo_active_group_id');
      }
    } catch (e) {
      void e;
    }

    set((state) => {
      if (!activeGroupId) {
        return {
          activeGroupId: null,
          activeGroupMeta: null,
          activeChannelId: null,
          channels: [],
          members: [],
        };
      }

      const cached = state.groupSnapshots[activeGroupId];
      if (cached) {
        const currentValid = cached.channels.some((c) => c.id === state.activeChannelId);
        const firstText = cached.channels.find((c) => c.type === 'text');
        const activeChannelId = currentValid ? state.activeChannelId : (firstText?.id ?? null);

        return {
          activeGroupId,
          activeGroupMeta: cached.group,
          channels: cached.channels,
          members: cached.members,
          activeChannelId,
          unreadCounts: activeChannelId
            ? { ...state.unreadCounts, [activeChannelId]: 0 }
            : state.unreadCounts,
        };
      }

      const group = state.groups.find((g) => g.id === activeGroupId);
      return {
        activeGroupId,
        activeGroupMeta: group
          ? {
              id: group.id,
              name: group.name,
              ownerId: group.ownerId ?? '',
              createdAt: Date.now(),
            }
          : null,
        channels: [],
        members: [],
        activeChannelId: null,
      };
    });
  },

  setSnapshot: (activeGroupMeta, channels, members, inviteCode) => {
    set((state) => {
      const updatedGroups = state.groups.some((g) => g.id === activeGroupMeta.id)
        ? state.groups.map((g) =>
            g.id === activeGroupMeta.id
              ? { id: g.id, name: activeGroupMeta.name, ownerId: activeGroupMeta.ownerId }
              : g,
          )
        : [
            ...state.groups,
            {
              id: activeGroupMeta.id,
              name: activeGroupMeta.name,
              ownerId: activeGroupMeta.ownerId,
            },
          ];
      try {
        localStorage.setItem('echo_groups', JSON.stringify(updatedGroups));
      } catch (e) {
        void e;
      }

      const updatedSnapshots = {
        ...state.groupSnapshots,
        [activeGroupMeta.id]: {
          group: activeGroupMeta,
          channels,
          members,
          inviteCode,
        },
      };

      // Only update active channel/meta/members if this group is STILL the active group!
      const isActive = state.activeGroupId === activeGroupMeta.id;
      if (!isActive) {
        return {
          groups: updatedGroups,
          groupSnapshots: updatedSnapshots,
        };
      }

      // Pick first text channel if none active or current is invalid
      const currentValid = channels.some((c) => c.id === state.activeChannelId);
      const firstText = channels.find((c) => c.type === 'text');
      const activeChannelId = currentValid ? state.activeChannelId : (firstText?.id ?? null);
      return {
        groups: updatedGroups,
        groupSnapshots: updatedSnapshots,
        activeGroupMeta,
        channels,
        members,
        activeChannelId,
      };
    });
  },

  removeGroup: (groupId) =>
    set((state) => {
      const updated = state.groups.filter((g) => g.id !== groupId);
      try {
        localStorage.setItem('echo_groups', JSON.stringify(updated));
      } catch (e) {
        void e;
      }

      // Nobody could open these channels any more to have read them.
      const channelIds = state.groupSnapshots[groupId]?.channels.map((c) => c.id) ?? [];
      const forgotten = {
        groupSnapshots: without(state.groupSnapshots, groupId),
        unreadCounts: channelIds.reduce((counts, id) => without(counts, id), state.unreadCounts),
      };

      if (state.activeGroupId === groupId) {
        try {
          localStorage.removeItem('echo_active_group_id');
        } catch (e) {
          void e;
        }
        return {
          groups: updated,
          ...forgotten,
          activeGroupId: null,
          activeGroupMeta: null,
          channels: [],
          members: [],
          activeChannelId: null,
        };
      }

      return { groups: updated, ...forgotten };
    }),

  addMember: (groupId, member) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ members }) => ({
        members: members.some((m) => m.userId === member.userId) ? members : [...members, member],
      })),
    ),

  renameMember: (groupId, userId, displayName) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ members }) => ({
        members: members.map((m) => (m.userId === userId ? { ...m, displayName } : m)),
      })),
    ),

  setMemberRoles: (groupId, memberRoles) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ members }) => ({
        members: members.map((m) => ({ ...m, roleIds: memberRoles[m.userId] })),
      })),
    ),

  removeMember: (groupId, userId) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ members }) => ({
        members: members.filter((m) => m.userId !== userId),
      })),
    ),

  setActiveChannel: (activeChannelId) =>
    set((state) => ({
      activeChannelId,
      unreadCounts: activeChannelId
        ? { ...state.unreadCounts, [activeChannelId]: 0 }
        : state.unreadCounts,
      replyingTo: null,
      editingMessageId: null,
      activeThreadMessage: null,
    })),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  addMessage: (channelId, message) =>
    set((state) => {
      // If it's a thread message, add to threadMessages instead of main channel messages
      if (message.threadId) {
        const threadList = state.threadMessages[message.threadId] ?? [];
        if (threadList.some((m) => m.id === message.id)) return state;
        return {
          threadMessages: {
            ...state.threadMessages,
            [message.threadId]: [...threadList, message],
          },
        };
      }

      const list = state.messages[channelId] ?? [];
      if (list.some((m) => m.id === message.id)) return state;
      const currentTyping = state.typingUsers[channelId] ?? [];
      const updatedTyping = currentTyping.filter((name) => name !== message.authorName);
      const isUnread = !isConversationVisible(channelId, state.activeChannelId === channelId);
      const currentUnread = state.unreadCounts[channelId] ?? 0;

      return {
        messages: {
          ...state.messages,
          [channelId]: [...list, message],
        },
        typingUsers: {
          ...state.typingUsers,
          [channelId]: updatedTyping,
        },
        unreadCounts: isUnread
          ? { ...state.unreadCounts, [channelId]: currentUnread + 1 }
          : state.unreadCounts,
      };
    }),

  updateMessage: (channelId, messageId, content, editedAt, threadCount, threadLastReplyAt) =>
    set((state) => {
      const list = state.messages[channelId] ?? [];
      const updatedMessages = list.map((m) => {
        if (m.id !== messageId) return m;
        return {
          ...m,
          ...(content !== undefined ? { content } : {}),
          ...(editedAt !== undefined ? { editedAt } : {}),
          ...(threadCount !== undefined ? { threadCount } : {}),
          ...(threadLastReplyAt !== undefined ? { threadLastReplyAt } : {}),
        };
      });

      // Also update inside threadMessages if present
      const updatedThreadMessages = { ...state.threadMessages };
      for (const [tId, tMsgs] of Object.entries(updatedThreadMessages)) {
        if (tMsgs.some((m) => m.id === messageId)) {
          updatedThreadMessages[tId] = tMsgs.map((m) => {
            if (m.id !== messageId) return m;
            return {
              ...m,
              ...(content !== undefined ? { content } : {}),
              ...(editedAt !== undefined ? { editedAt } : {}),
            };
          });
        }
      }

      const updatedActiveThread =
        state.activeThreadMessage?.id === messageId
          ? {
              ...state.activeThreadMessage,
              ...(content !== undefined ? { content } : {}),
              ...(threadCount !== undefined ? { threadCount } : {}),
              ...(threadLastReplyAt !== undefined ? { threadLastReplyAt } : {}),
            }
          : state.activeThreadMessage;

      return {
        messages: {
          ...state.messages,
          [channelId]: updatedMessages,
        },
        threadMessages: updatedThreadMessages,
        activeThreadMessage: updatedActiveThread,
      };
    }),

  deleteMessage: (channelId, messageId) =>
    set((state) => {
      const erase = (list: Message[]): Message[] =>
        list.map((m) =>
          m.id === messageId ? { ...m, deleted: true, content: '', attachments: [] } : m,
        );
      const thread = Object.entries(state.threadMessages).find(([, list]) =>
        list.some((m) => m.id === messageId),
      );
      return {
        messages: { ...state.messages, [channelId]: erase(state.messages[channelId] ?? []) },
        ...(thread
          ? { threadMessages: { ...state.threadMessages, [thread[0]]: erase(thread[1]) } }
          : {}),
        activeThreadMessage:
          state.activeThreadMessage?.id === messageId ? null : state.activeThreadMessage,
        replyingTo: state.replyingTo?.id === messageId ? null : state.replyingTo,
      };
    }),

  replaceLocked: (opened) =>
    set((state) => {
      const byId = new Map(opened.map((m) => [m.id, m]));
      const open = (message: Message): Message => {
        const known = isSealed(message.content) ? byId.get(message.id) : undefined;
        if (!known) return message;
        const { content, attachments, replyToContent, poll } = known;
        const changed = { ...message, content, attachments, replyToContent, isSealed: true };
        return poll && message.poll
          ? { ...changed, poll: keepPollText(poll, message.poll) }
          : changed;
      };
      const openLists = (lists: Record<string, Message[]>): Record<string, Message[]> =>
        Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, list.map(open)]));
      return {
        messages: openLists(state.messages),
        threadMessages: openLists(state.threadMessages),
        activeThreadMessage: state.activeThreadMessage && open(state.activeThreadMessage),
      };
    }),

  updatePoll: (channelId, messageId, poll) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [channelId]: (state.messages[channelId] ?? []).map((m) =>
          m.id === messageId ? { ...m, poll: keepPollText(m.poll, poll) } : m,
        ),
      },
      activeThreadMessage:
        state.activeThreadMessage?.id === messageId
          ? {
              ...state.activeThreadMessage,
              poll: keepPollText(state.activeThreadMessage.poll, poll),
            }
          : state.activeThreadMessage,
    })),

  updateReactions: (channelId, messageId, reactions) =>
    set((state) => {
      const list = state.messages[channelId] ?? [];
      const updatedThreadMessages = { ...state.threadMessages };
      for (const [tId, tMsgs] of Object.entries(updatedThreadMessages)) {
        if (tMsgs.some((m) => m.id === messageId)) {
          updatedThreadMessages[tId] = tMsgs.map((m) =>
            m.id === messageId ? { ...m, reactions } : m,
          );
        }
      }
      return {
        messages: {
          ...state.messages,
          [channelId]: list.map((m) => (m.id === messageId ? { ...m, reactions } : m)),
        },
        threadMessages: updatedThreadMessages,
      };
    }),

  setReplyingTo: (replyingTo) => set({ replyingTo }),
  setEditingMessageId: (editingMessageId) => set({ editingMessageId }),
  markChannelRead: (channelId) =>
    set((state) => ({
      unreadCounts: { ...state.unreadCounts, [channelId]: 0 },
    })),

  setHistory: (channelId, messages, hasMore) =>
    set((state) => {
      const known = state.messages[channelId] ?? [];
      const { messages: merged, hasOlder } = mergeHistory(known, messages, hasMore, byMessageId);
      return {
        historyVersions: {
          ...state.historyVersions,
          [channelId]: (state.historyVersions[channelId] ?? 0) + 1,
        },
        ...(hasOlder === undefined
          ? {}
          : { hasOlderMessages: { ...state.hasOlderMessages, [channelId]: hasOlder } }),
        messages: {
          ...state.messages,
          [channelId]: merged,
        },
      };
    }),

  addChannel: (groupId, channel) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ channels }) => ({
        channels: channels.some((c) => c.id === channel.id) ? channels : [...channels, channel],
      })),
    ),

  removeChannel: (groupId, channelId) =>
    set((state) => ({
      ...patchGroupLists(state, groupId, ({ channels }) => ({
        channels: channels.filter((c) => c.id !== channelId),
      })),
      activeChannelId: state.activeChannelId === channelId ? null : state.activeChannelId,
      unreadCounts: without(state.unreadCounts, channelId),
    })),

  updateChannel: (groupId, channelId, name) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ channels }) => ({
        channels: channels.map((c) => (c.id === channelId ? { ...c, name } : c)),
      })),
    ),

  orderChannels: (groupId, channelIds) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ channels }) => {
        const placeOf = ({ id }: Channel): number =>
          channelIds.includes(id) ? channelIds.indexOf(id) : channelIds.length;
        return { channels: [...channels].sort((a, b) => placeOf(a) - placeOf(b)) };
      }),
    ),

  renameGroup: (groupId, name) => {
    const { groups, setGroups } = useChatStore.getState();
    setGroups(groups.map((g) => (g.id === groupId ? { ...g, name } : g)));
    set((state) => {
      const cached = state.groupSnapshots[groupId];
      const meta = state.activeGroupMeta;
      return {
        activeGroupMeta: meta?.id === groupId ? { ...meta, name } : meta,
        ...(cached && {
          groupSnapshots: {
            ...state.groupSnapshots,
            [groupId]: { ...cached, group: { ...cached.group, name } },
          },
        }),
      };
    });
  },

  setMemberPresence: (groupId, userId, { status, presence }) =>
    set((state) =>
      patchGroupLists(state, groupId, ({ members }) => ({
        members: members.map((m) => (m.userId === userId ? { ...m, status, presence } : m)),
      })),
    ),

  setTypingUser: (channelId, displayName) => {
    set((state) => {
      const current = state.typingUsers[channelId] ?? [];
      if (current.includes(displayName)) return state;
      return {
        typingUsers: {
          ...state.typingUsers,
          [channelId]: [...current, displayName],
        },
      };
    });

    // Auto remove after 3.5 seconds
    setTimeout(() => {
      set((state) => {
        const current = state.typingUsers[channelId] ?? [];
        return {
          typingUsers: {
            ...state.typingUsers,
            [channelId]: current.filter((n) => n !== displayName),
          },
        };
      });
    }, 3500);
  },

  setInviteCode: (groupId, inviteCode) =>
    set((state) => {
      const cached = state.groupSnapshots[groupId];
      if (!cached) return state;
      return { groupSnapshots: { ...state.groupSnapshots, [groupId]: { ...cached, inviteCode } } };
    }),
}));

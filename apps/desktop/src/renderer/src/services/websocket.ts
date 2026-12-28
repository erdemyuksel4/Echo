import { isMuted } from '../stores/useMuteStore';
import { isConversationVisible } from '../stores/useChatWindowStore';
import {
  WsClientEvents,
  WsServerEvents,
  type WsEnvelope,
  type GroupSnapshot,
  type Message,
  type Channel,
  type GroupMember,
  type VoiceParticipant,
  type ClientVoiceStatePayload,
  type VoiceSignalData,
  type Attachment,
  type ScreenShareState,
  type ScreenQualityPreset,
  type MusicPlaybackState,
  type MusicAction,
  type GroupPhoto,
  type ServerMemberUpdatedPayload,
} from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useMusicStore } from '../stores/useMusicStore';
import { soundService } from './sound';
import { getVoiceSound } from './voiceSounds';
import {
  answerGroupPhotoRequest,
  receiveGroupPhoto,
  requestGroupPhoto,
  requestMissingGroupPhoto,
} from './groupPhoto';
import { SERVER_WS_URL } from '../config';
import { webrtcService } from './webrtc';
import { p2pFileTransferService } from './p2pFileTransfer';
import { getDeviceId } from './deviceId';
import { announceProfiles, handleProfileSignal, syncOwnName } from './profiles';
import { screenShareTransport } from './screenShare/transport';
import { botManager } from './bots/BotManager';

type ClientVoiceStatePayloadState = Omit<ClientVoiceStatePayload, 'channelId'>;

interface ManagedSocket {
  groupId: string;
  ws: WebSocket;
  pingInterval: ReturnType<typeof setInterval> | null;
  reconnectTimeout: ReturnType<typeof setTimeout> | null;
  reconnectAttempt: number;
  isIntentionallyClosed: boolean;
  isAuthenticated: boolean;
  pendingQueue: WsEnvelope[];
}

const toChannelName = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, '-');

class EchoWebSocketService {
  private activeGroupId: string | null = null;
  private sockets: Map<string, ManagedSocket> = new Map();
  private lastTypingSentTime = 0;

  connect(groupId: string): void {
    this.activeGroupId = groupId;

    const existing = this.sockets.get(groupId);
    if (existing) {
      if (existing.ws.readyState === WebSocket.OPEN) {
        if (existing.isAuthenticated) {
          useChatStore.getState().setConnectionStatus('connected');
          const currentChanId = useChatStore.getState().activeChannelId;
          if (currentChanId) {
            this.fetchHistory(currentChanId);
          }
          this.syncVoiceParticipants(groupId);

          // The socket never dropped, so the server still has us in the voice channel.
          // Joining again here would needlessly rebuild every peer connection.
          const voiceState = useVoiceStore.getState();
          if (voiceState.currentGroupId === groupId && voiceState.currentChannelId) {
            this.sendVoiceState(voiceState.currentChannelId, {
              muted: voiceState.isMuted,
              deafened: voiceState.isDeafened,
              speaking: voiceState.isSpeaking,
              camera: voiceState.isCameraActive,
            });
          }
        } else {
          useChatStore.getState().setConnectionStatus('connecting');
        }
        return;
      }
      if (existing.ws.readyState === WebSocket.CONNECTING) {
        useChatStore.getState().setConnectionStatus('connecting');
        return;
      }
    }

    this.initSocket(groupId);
  }

  private initSocket(groupId: string): ManagedSocket {
    const prev = this.sockets.get(groupId);
    if (prev) {
      this.cleanupSocketTimers(prev);
      if (prev.ws.readyState === WebSocket.OPEN || prev.ws.readyState === WebSocket.CONNECTING) {
        prev.isIntentionallyClosed = true;
        try {
          prev.ws.close(1000, 'Re-initializing');
        } catch {
          // ignore
        }
      }
    }

    if (groupId === this.activeGroupId) {
      useChatStore.getState().setConnectionStatus('connecting');
    }

    const wsUrl = `${SERVER_WS_URL}/ws/group/${groupId}`;
    const socket = new WebSocket(wsUrl);

    const managed: ManagedSocket = {
      groupId,
      ws: socket,
      pingInterval: null,
      reconnectTimeout: null,
      reconnectAttempt: prev ? prev.reconnectAttempt : 0,
      isIntentionallyClosed: false,
      isAuthenticated: false,
      pendingQueue: [],
    };
    this.sockets.set(groupId, managed);

    socket.onopen = async () => {
      if (managed.ws !== socket) return;
      managed.reconnectAttempt = 0;

      // Perform auth signature immediately
      try {
        const timestamp = Date.now();
        const signed = await window.echoApi?.signAuth(groupId, timestamp);
        if (!signed) {
          throw new Error('İmzalama başarısız');
        }

        const authPayload: WsEnvelope = {
          v: 1,
          t: WsClientEvents.AUTH,
          d: {
            userId: signed.userId,
            pubkey: signed.pubkey,
            ts: timestamp,
            sig: signed.sig,
            deviceId: getDeviceId(),
            voiceChannelId: this.voiceChannelIn(groupId),
          },
        };
        socket.send(JSON.stringify(authPayload));

        // Setup 15s ping for aggressive keepalive against edge proxy drops
        managed.pingInterval = setInterval(() => {
          if (managed.ws?.readyState === WebSocket.OPEN) {
            managed.ws.send('ping');
          }
        }, 15_000);
      } catch (err) {
        console.error(`Failed to sign auth for WebSocket (${groupId}):`, err);
        socket.close(4001, 'Auth sign failed');
      }
    };

    socket.onmessage = (event) => {
      if (managed.ws !== socket) return;
      if (event.data === 'pong') return; // Pong reply from DO hibernation auto-response

      try {
        const envelope: WsEnvelope = JSON.parse(event.data);
        this.handleEvent(groupId, envelope);
      } catch (err) {
        console.warn(`Failed to parse incoming WS message (${groupId}):`, err);
      }
    };

    socket.onclose = (event) => {
      if (managed.ws !== socket) return;
      this.cleanupSocketTimers(managed);
      managed.isAuthenticated = false;

      if (groupId === this.activeGroupId) {
        useChatStore.getState().setConnectionStatus('disconnected');
      }

      const isForbidden = event.code === 4003;
      const isAuthExhausted = event.code === 4001 && managed.reconnectAttempt >= 3;

      if (!managed.isIntentionallyClosed && !isForbidden && !isAuthExhausted) {
        this.scheduleReconnect(groupId);
      } else {
        this.sockets.delete(groupId);
      }
    };

    socket.onerror = (err) => {
      console.warn(`WebSocket error (${groupId}):`, err);
    };

    return managed;
  }

  /** The voice channel of this group we are really in, with a microphone and connections. */
  private voiceChannelIn(groupId: string): string | undefined {
    const { currentGroupId, currentChannelId } = useVoiceStore.getState();
    const isHere = currentGroupId === groupId && webrtcService.isInChannel();
    return (isHere && currentChannelId) || undefined;
  }

  private handleEvent(groupId: string, envelope: WsEnvelope): void {
    const chatStore = useChatStore.getState();
    const isActive = groupId === this.activeGroupId;

    switch (envelope.t) {
      case WsServerEvents.AUTH_OK: {
        const managed = this.sockets.get(groupId);
        const joinIsQueued = managed?.pendingQueue.some((e) => e.t === WsClientEvents.VOICE_JOIN);
        if (managed) {
          managed.isAuthenticated = true;
          if (managed.pendingQueue.length > 0) {
            for (const env of managed.pendingQueue) {
              if (managed.ws.readyState === WebSocket.OPEN) {
                managed.ws.send(JSON.stringify(env));
              }
            }
            managed.pendingQueue = [];
          }
        }
        if (isActive) {
          chatStore.setConnectionStatus('connected');
        }

        // If user is currently in a voice channel in this group, re-assert voice presence
        const voiceState = useVoiceStore.getState();
        if (
          voiceState.currentGroupId === groupId &&
          voiceState.currentChannelId &&
          webrtcService.isInChannel()
        ) {
          if (!joinIsQueued) {
            this.sendToGroup(groupId, WsClientEvents.VOICE_JOIN, {
              channelId: voiceState.currentChannelId,
            });
          }
          this.sendVoiceState(voiceState.currentChannelId, {
            muted: voiceState.isMuted,
            deafened: voiceState.isDeafened,
            speaking: voiceState.isSpeaking,
            camera: voiceState.isCameraActive,
          });
        }
        this.syncVoiceParticipants(groupId);
        break;
      }

      case WsServerEvents.SNAPSHOT: {
        const snapshot = envelope.d as GroupSnapshot;
        chatStore.setSnapshot(
          snapshot.group,
          snapshot.channels,
          snapshot.members,
          snapshot.inviteCode,
        );

        requestGroupPhoto(groupId, snapshot.members);
        syncOwnName(groupId, snapshot.members);
        announceProfiles(groupId, snapshot.members);

        if (isActive) {
          // Fetch history for first active channel
          const activeChanId = useChatStore.getState().activeChannelId;
          if (activeChanId) {
            this.fetchHistory(activeChanId);
          }
        }
        break;
      }

      case WsServerEvents.MSG_NEW: {
        const message = envelope.d as Message;
        if (isActive) {
          chatStore.addMessage(message.channelId, message);
        }

        // Only the sender's client runs a command, otherwise every member would run it once more
        const isOwnMessage = message.authorId === useAuthStore.getState().identity?.userId;
        if (isOwnMessage && message.content?.trim().startsWith('!')) {
          void botManager.handleMessage(message.content, {
            groupId,
            channelId: message.channelId,
            senderUserId: message.authorId,
            senderDisplayName: message.authorName,
          });
        }

        const currentUserId = useAuthStore.getState().identity?.userId;
        const currentUserName = useAuthStore.getState().identity?.displayName;

        // Sound and notification if sent by another user
        if (currentUserId && message.authorId !== currentUserId) {
          const channel = chatStore.channels.find((c) => c.id === message.channelId);
          const chanName = channel ? `#${channel.name}` : 'Sohbet';
          const isMentioned =
            currentUserName &&
            (message.content.includes(`@${currentUserName}`) ||
              message.content.includes('@everyone'));
          const isVisible =
            isActive &&
            isConversationVisible(
              message.channelId,
              chatStore.activeChannelId === message.channelId,
            );

          // Being mentioned still gets through, as everywhere else.
          if (isMentioned || !isMuted(message.channelId, groupId)) {
            soundService.playNotification();
            if (!isVisible || isMentioned) {
              void window.echoApi?.showNotification({
                title: `${message.authorName} (${chanName})`,
                body: message.content.slice(0, 120),
              });
            }
          }

          const updatedUnreads = useChatStore.getState().unreadCounts;
          const totalUnread = Object.values(updatedUnreads).reduce((a, b) => a + b, 0);
          void window.echoApi?.setBadgeCount(totalUnread);
        }
        break;
      }

      case WsServerEvents.MSG_UPDATED: {
        if (isActive) {
          const data = envelope.d as {
            channelId: string;
            messageId: string;
            content?: string;
            editedAt?: number | null;
            threadCount?: number;
            threadLastReplyAt?: number | null;
          };
          chatStore.updateMessage(
            data.channelId,
            data.messageId,
            data.content,
            data.editedAt,
            data.threadCount,
            data.threadLastReplyAt,
          );
        }
        break;
      }

      case WsServerEvents.MSG_DELETED: {
        if (isActive) {
          const data = envelope.d as { channelId: string; messageId: string };
          chatStore.deleteMessage(data.channelId, data.messageId);
        }
        break;
      }

      case WsServerEvents.REACT_UPDATED: {
        if (isActive) {
          const data = envelope.d as {
            channelId: string;
            messageId: string;
            emoji: string;
            reactions: Record<string, string[]>;
          };
          chatStore.updateReactions(data.channelId, data.messageId, data.reactions);
        }
        break;
      }

      case WsServerEvents.HISTORY_DATA: {
        if (isActive) {
          const data = envelope.d as { channelId: string; messages: Message[]; hasMore?: boolean };
          chatStore.setHistory(data.channelId, data.messages, data.hasMore ?? false);
        }
        break;
      }

      case WsServerEvents.THREAD_DATA: {
        if (isActive) {
          const data = envelope.d as {
            channelId: string;
            threadId: string;
            messages: Message[];
            hasMore: boolean;
          };
          chatStore.setThreadHistory(data.threadId, data.messages);
        }
        break;
      }

      case WsServerEvents.TYPING_USER: {
        if (isActive) {
          const data = envelope.d as { channelId: string; displayName: string };
          chatStore.setTypingUser(data.channelId, data.displayName);
        }
        break;
      }

      case WsServerEvents.PRESENCE_CHANGED: {
        const data = envelope.d as { userId: string; status: 'online' | 'idle' | 'offline' };
        chatStore.setMemberPresence(groupId, data.userId, data.status);
        if (data.status === 'online') requestMissingGroupPhoto(groupId, data.userId);
        break;
      }

      case WsServerEvents.CHANNEL_CREATED: {
        const channel = envelope.d as Channel;
        chatStore.addChannel(groupId, channel);
        break;
      }

      case WsServerEvents.CHANNEL_UPDATED: {
        const data = envelope.d as { channelId: string; name: string };
        chatStore.updateChannel(groupId, data.channelId, data.name);
        break;
      }

      case WsServerEvents.CHANNEL_DELETED: {
        const data = envelope.d as { channelId: string };
        chatStore.removeChannel(groupId, data.channelId);
        break;
      }

      case WsServerEvents.MEMBER_JOINED: {
        const member = envelope.d as GroupMember;
        chatStore.addMember(groupId, member);
        break;
      }

      case WsServerEvents.MEMBER_UPDATED: {
        const { userId, displayName } = envelope.d as ServerMemberUpdatedPayload;
        chatStore.renameMember(groupId, userId, displayName);
        useVoiceStore.getState().renameParticipant(userId, displayName);
        break;
      }

      case WsServerEvents.MEMBER_LEFT: {
        const data = envelope.d as { groupId: string; userId: string };
        chatStore.removeMember(groupId, data.userId);
        break;
      }

      case WsServerEvents.GROUP_DELETED: {
        const data = envelope.d as { groupId: string };
        chatStore.removeGroup(data.groupId);
        if (useVoiceStore.getState().currentGroupId === data.groupId) {
          webrtcService.leave();
        }
        this.closeSocket(data.groupId);
        break;
      }

      case WsServerEvents.VOICE_USER_JOINED: {
        const data = envelope.d as {
          channelId: string;
          userId: string;
          displayName: string;
          currentParticipants: VoiceParticipant[];
          customSound?: boolean;
        };
        const myUserId = useAuthStore.getState().identity?.userId;
        const voiceStore = useVoiceStore.getState();
        const wasPresent = voiceStore.channelParticipants[data.channelId]?.some(
          (p) => p.userId === data.userId,
        );
        if (!wasPresent && data.channelId === voiceStore.currentChannelId) {
          const ownSound = data.userId === myUserId ? getVoiceSound('join') : null;
          if (ownSound) soundService.playVoiceSound(ownSound);
          else if (!data.customSound) {
            soundService.play(data.userId.startsWith('bot-') ? 'botJoin' : 'join');
          }
        }

        if (data.userId === myUserId) {
          // When current user joins, update full participant list including existing ones and self
          const allParticipants: VoiceParticipant[] = [
            ...data.currentParticipants.filter((p) => p.userId !== data.userId),
            {
              userId: data.userId,
              displayName: data.displayName,
              muted: voiceStore.isMuted,
              deafened: voiceStore.isDeafened,
              speaking: false,
              camera: false,
            },
          ];
          voiceStore.setChannelParticipants(data.channelId, allParticipants);
        } else {
          // Another user joined: add them to participants list
          voiceStore.addChannelParticipant(data.channelId, {
            userId: data.userId,
            displayName: data.displayName,
            muted: false,
            deafened: false,
            speaking: false,
            camera: false,
          });
        }

        if (data.channelId === voiceStore.currentChannelId) {
          webrtcService.handleUserJoined(
            data.channelId,
            data.userId,
            data.displayName,
            data.currentParticipants,
          );
        }
        break;
      }

      case WsServerEvents.VOICE_USER_LEFT: {
        const data = envelope.d as { channelId: string; userId: string; customSound?: boolean };
        const voiceStore = useVoiceStore.getState();
        const wasPresent = voiceStore.channelParticipants[data.channelId]?.some(
          (p) => p.userId === data.userId,
        );
        if (wasPresent && !data.customSound && data.channelId === voiceStore.currentChannelId) {
          soundService.play(data.userId.startsWith('bot-') ? 'botLeave' : 'leave');
        }
        voiceStore.removeChannelParticipant(data.channelId, data.userId);
        webrtcService.handleUserLeft(data.channelId, data.userId);
        botManager.handleUserLeft(data.userId);
        break;
      }

      case WsServerEvents.VOICE_SIGNAL: {
        const data = envelope.d as {
          channelId: string;
          fromUserId: string;
          signal: VoiceSignalData;
          targetBotId?: string;
        };
        const currentChannelId = useVoiceStore.getState().currentChannelId;
        if (currentChannelId && data.channelId === currentChannelId) {
          if (data.targetBotId) {
            botManager.handleBotSignal(data.targetBotId, data.fromUserId, data.signal);
          } else {
            void webrtcService.handleSignal(data.fromUserId, data.signal, data.channelId);
          }
        }
        break;
      }

      case WsServerEvents.VOICE_STATE: {
        const data = envelope.d as {
          channelId: string;
          userId: string;
          muted: boolean;
          deafened: boolean;
          speaking: boolean;
          camera?: boolean;
          playingSound?: boolean;
        };
        const voiceStore = useVoiceStore.getState();
        const before = voiceStore.channelParticipants[data.channelId]?.find(
          (p) => p.userId === data.userId,
        );
        if (data.camera && before && !before.camera) {
          if (data.channelId === voiceStore.currentChannelId) soundService.play('cameraOn');
        }
        voiceStore.updateChannelParticipantState(data.channelId, data.userId, {
          muted: data.muted,
          deafened: data.deafened,
          speaking: data.speaking,
          camera: data.camera,
          playingSound: data.playingSound,
        });
        if (Boolean(before?.playingSound) !== Boolean(data.playingSound)) {
          webrtcService.applyPeerGain(data.userId);
        }
        break;
      }

      case WsServerEvents.VOICE_PARTICIPANTS: {
        const data = envelope.d as {
          channelId: string;
          participants: VoiceParticipant[];
        };
        // Until our leave sound has ended, the server still counts us in the channel.
        const myUserId = useAuthStore.getState().identity?.userId;
        const participants = webrtcService.isLeavingChannel(data.channelId)
          ? data.participants.filter((p) => p.userId !== myUserId)
          : data.participants;
        useVoiceStore.getState().setChannelParticipants(data.channelId, participants);
        break;
      }

      case WsServerEvents.FILE_SIGNAL: {
        const data = envelope.d as {
          fromUserId: string;
          signal: unknown;
        };
        if (handleProfileSignal(groupId, data.fromUserId, data.signal)) break;
        void p2pFileTransferService.handleSignal(data.fromUserId, data.signal);
        break;
      }

      case WsServerEvents.SHARE_STARTED: {
        const data = envelope.d as ScreenShareState;
        const shareStore = useScreenShareStore.getState();
        const isNew = !shareStore.activeShares.some((share) => share.userId === data.userId);
        if (isNew && data.channelId === useVoiceStore.getState().currentChannelId) {
          soundService.play('streamStart');
        }
        shareStore.addOrUpdateShare(data);
        break;
      }

      case WsServerEvents.SHARE_STOPPED: {
        const data = envelope.d as { channelId: string; userId: string };
        if (data.channelId === useVoiceStore.getState().currentChannelId) {
          soundService.play('streamStop');
        }
        useScreenShareStore.getState().removeShare(data.userId);
        break;
      }

      case WsServerEvents.SHARE_ACTIVE_LIST: {
        const data = envelope.d as { channelId: string; shares: ScreenShareState[] };
        useScreenShareStore.getState().setActiveShares(data.shares);
        break;
      }

      case WsServerEvents.SHARE_SIGNAL: {
        const data = envelope.d as { channelId: string; fromUserId: string; signal: unknown };
        void screenShareTransport.handleSignal(data.fromUserId, data.channelId, data.signal);
        break;
      }

      case WsServerEvents.GROUP_PHOTO: {
        receiveGroupPhoto(groupId, envelope.d);
        break;
      }

      case WsServerEvents.GROUP_PHOTO_REQUEST: {
        answerGroupPhotoRequest(groupId, envelope.d);
        break;
      }

      case WsServerEvents.MUSIC_STATE: {
        const data = envelope.d as MusicPlaybackState;
        useMusicStore.getState().setPlaybackState(data);
        const myUserId = useAuthStore.getState().identity?.userId;
        const isHost = data.hostUserId === myUserId;
        botManager.syncHostStatus(isHost, data.channelId);
        webrtcService.syncBotPeerState(data.channelId, data.hostUserId);
        break;
      }

      case WsServerEvents.ERROR: {
        const data = envelope.d as { code: string; message: string };
        console.error(`Server error (${groupId}):`, data.code, data.message);
        break;
      }
    }
  }

  sendMusicAction(action: MusicAction): void {
    this.send(WsClientEvents.MUSIC_ACTION, action);
  }

  sendMessage(
    channelId: string,
    content: string,
    replyTo?: string,
    attachments?: Attachment[],
    threadId?: string,
  ): void {
    const trimmed = content.trim();
    if (!trimmed && (!attachments || attachments.length === 0)) return;
    this.send(WsClientEvents.MSG_SEND, {
      channelId,
      content: trimmed,
      replyTo: replyTo ?? null,
      attachments: attachments ?? [],
      threadId: threadId ?? null,
    });
  }

  editMessage(channelId: string, messageId: string, content: string): void {
    if (!content.trim()) return;
    this.send(WsClientEvents.MSG_EDIT, {
      channelId,
      messageId,
      content: content.trim(),
    });
  }

  deleteMessage(channelId: string, messageId: string): void {
    this.send(WsClientEvents.MSG_DELETE, {
      channelId,
      messageId,
    });
  }

  addReaction(channelId: string, messageId: string, emoji: string): void {
    this.send(WsClientEvents.REACT_ADD, {
      channelId,
      messageId,
      emoji,
    });
  }

  removeReaction(channelId: string, messageId: string, emoji: string): void {
    this.send(WsClientEvents.REACT_REMOVE, {
      channelId,
      messageId,
      emoji,
    });
  }

  sendTyping(channelId: string): void {
    const now = Date.now();
    if (now - this.lastTypingSentTime < 3000) return; // En fazla 3 saniyede bir
    this.lastTypingSentTime = now;
    this.send(WsClientEvents.TYPING, { channelId });
  }

  fetchHistory(channelId: string, before?: string): void {
    this.send(WsClientEvents.HISTORY_FETCH, {
      channelId,
      before,
      limit: before ? 50 : 100,
    });
  }

  fetchThread(channelId: string, threadId: string, before?: string): void {
    this.send(WsClientEvents.THREAD_FETCH, {
      channelId,
      threadId,
      before,
      limit: 50,
    });
  }

  createChannel(name: string, type: 'text' | 'voice'): void {
    this.send(WsClientEvents.CHANNEL_CREATE, {
      name: toChannelName(name),
      type,
    });
  }

  renameChannel(channelId: string, name: string): void {
    this.send(WsClientEvents.CHANNEL_RENAME, { channelId, name: toChannelName(name) });
  }

  deleteChannel(channelId: string): void {
    this.send(WsClientEvents.CHANNEL_DELETE, { channelId });
  }

  sendGroupPhoto(groupId: string, photo: GroupPhoto, targetUserId?: string): void {
    this.sendToGroup(groupId, WsClientEvents.GROUP_PHOTO, { photo, targetUserId });
  }

  requestGroupPhoto(groupId: string, targetUserId: string, knownUpdatedAt: number): void {
    this.sendToGroup(groupId, WsClientEvents.GROUP_PHOTO_REQUEST, {
      targetUserId,
      knownUpdatedAt,
    });
  }

  joinVoice(groupId: string, channelId: string, customSound = false): void {
    let managed = this.sockets.get(groupId);
    if (!managed || managed.ws.readyState !== WebSocket.OPEN) {
      managed = this.initSocket(groupId);
    }
    this.sendToGroup(groupId, WsClientEvents.VOICE_JOIN, { channelId, customSound });
  }

  leaveVoice(channelId: string, targetGroupId?: string, customSound = false): void {
    const gId = targetGroupId ?? useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (gId) {
      this.sendToGroup(gId, WsClientEvents.VOICE_LEAVE, { channelId, customSound });
      // If user is currently browsing another group or DM, close this background voice socket
      if (gId !== this.activeGroupId) {
        setTimeout(() => {
          this.closeSocket(gId);
        }, 300);
      }
    }
  }

  syncVoiceParticipants(groupId: string): void {
    this.sendToGroup(groupId, WsClientEvents.VOICE_SYNC, {});
  }

  sendVoiceSignal(
    channelId: string,
    targetUserId: string,
    signal: VoiceSignalData,
    asBotId?: string,
  ): void {
    const gId = useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (!gId) return;
    this.sendToGroup(gId, WsClientEvents.VOICE_SIGNAL, {
      channelId,
      targetUserId,
      signal,
      asBotId,
    });
  }

  sendVoiceState(
    channelId: string,
    state: ClientVoiceStatePayloadState,
    targetGroupId?: string,
  ): void {
    const gId = targetGroupId ?? useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (!gId) return;
    this.sendToGroup(gId, WsClientEvents.VOICE_STATE, {
      channelId,
      ...state,
    });
  }

  sendFileSignal(targetUserId: string, signal: unknown, groupId = this.activeGroupId): void {
    if (groupId) this.sendToGroup(groupId, WsClientEvents.FILE_SIGNAL, { targetUserId, signal });
  }

  isConnected(groupId: string): boolean {
    const managed = this.sockets.get(groupId);
    return Boolean(managed?.isAuthenticated && managed.ws.readyState === WebSocket.OPEN);
  }

  renameSelf(groupId: string, displayName: string): void {
    this.sendToGroup(groupId, WsClientEvents.MEMBER_RENAME, { displayName });
  }

  sendShareStart(
    channelId: string,
    quality: ScreenQualityPreset,
    mode: 'motion' | 'detail',
    hasAudio: boolean,
  ): void {
    const gId = useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (!gId) return;
    this.sendToGroup(gId, WsClientEvents.SHARE_START, {
      channelId,
      quality,
      mode,
      hasAudio,
    });
  }

  sendShareStop(channelId: string): void {
    const gId = useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (!gId) return;
    this.sendToGroup(gId, WsClientEvents.SHARE_STOP, { channelId });
  }

  sendShareSignal(channelId: string, targetUserId: string, signal: unknown): void {
    const gId = useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (!gId) return;
    this.sendToGroup(gId, WsClientEvents.SHARE_SIGNAL, {
      channelId,
      targetUserId,
      signal,
    });
  }

  private send(type: string, data: unknown): void {
    if (this.activeGroupId) {
      this.sendToGroup(this.activeGroupId, type, data);
    }
  }

  private sendToGroup(groupId: string, type: string, data: unknown): void {
    const managed = this.sockets.get(groupId);
    if (!managed) return;

    const payload: WsEnvelope = {
      v: 1,
      t: type,
      d: data,
    };

    if (type === WsClientEvents.AUTH) {
      if (managed.ws.readyState === WebSocket.OPEN) {
        managed.ws.send(JSON.stringify(payload));
      }
      return;
    }

    if (managed.ws.readyState === WebSocket.OPEN && managed.isAuthenticated) {
      managed.ws.send(JSON.stringify(payload));
    } else if (
      managed.ws.readyState === WebSocket.CONNECTING ||
      (managed.ws.readyState === WebSocket.OPEN && !managed.isAuthenticated)
    ) {
      if (managed.pendingQueue.length < 50) {
        managed.pendingQueue.push(payload);
      }
    }
  }

  private scheduleReconnect(groupId: string): void {
    const managed = this.sockets.get(groupId);
    if (!managed) return;

    managed.reconnectAttempt++;
    // Exponential backoff: 1s, 2s, 4s, 8s, 16s, capped at 30s
    const delay = Math.min(1000 * Math.pow(2, managed.reconnectAttempt - 1), 30_000);
    managed.reconnectTimeout = setTimeout(() => {
      this.initSocket(groupId);
    }, delay);
  }

  private cleanupSocketTimers(managed: ManagedSocket): void {
    if (managed.pingInterval) {
      clearInterval(managed.pingInterval);
      managed.pingInterval = null;
    }
    if (managed.reconnectTimeout) {
      clearTimeout(managed.reconnectTimeout);
      managed.reconnectTimeout = null;
    }
  }

  private closeSocket(groupId: string): void {
    const managed = this.sockets.get(groupId);
    if (!managed) return;
    managed.isIntentionallyClosed = true;
    this.cleanupSocketTimers(managed);
    if (
      managed.ws.readyState === WebSocket.OPEN ||
      managed.ws.readyState === WebSocket.CONNECTING
    ) {
      try {
        managed.ws.close(1000, 'Intentional close');
      } catch {
        // ignore
      }
    }
    this.sockets.delete(groupId);
  }

  disconnect(): void {
    this.activeGroupId = null;
    useChatStore.getState().setConnectionStatus('disconnected');
  }

  disconnectAll(): void {
    this.activeGroupId = null;
    webrtcService.leave();
    for (const [groupId] of this.sockets) {
      this.closeSocket(groupId);
    }
    this.sockets.clear();
  }
}

export const wsService = new EchoWebSocketService();
export const echoWebSocketService = wsService;

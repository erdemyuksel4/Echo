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
  type ServerPollUpdatedPayload,
  type NameStyle,
  type PresenceMode,
  type PublicPresence,
  type PollDraft,
  isSealed,
  pollText,
  HISTORY_PAGE_SIZE,
  SEALED_PREFIX,
  ServerRolesUpdatedPayloadSchema,
  ServerGroupUpdatedPayloadSchema,
  ServerSilencesPayloadSchema,
  ServerBansPayloadSchema,
  ServerVoiceRemovedPayloadSchema,
  ChannelOrderPayloadSchema,
  DEFAULT_GROUP_SETTINGS,
  type ClientMemberRolePayload,
  type ClientRoleSavePayload,
} from '@echo/shared';
import { useChatStore } from '../stores/useChatStore';
import { useAuthStore } from '../stores/useAuthStore';
import { showToast } from '../stores/useMenuStore';
import { useVoiceStore } from '../stores/useVoiceStore';
import { getPeerSoundLevel } from '../stores/usePeerSoundStore';
import type { OutgoingMessage } from '../stores/useOutboxStore';
import { appVersion } from './appVersion';
import { sealForGroupChat, type GroupDraft } from './sealing';
import { setRoles } from '../stores/useRoleStore';
import { setGroupState } from '../stores/useGroupSettingsStore';
import { useScreenShareStore } from '../stores/useScreenShareStore';
import { useMusicStore } from '../stores/useMusicStore';
import { soundService } from './sound';
import {
  answerGroupPhotoRequest,
  receiveGroupPhoto,
  requestGroupPhoto,
  requestMissingGroupPhoto,
} from './groupPhoto';
import { SERVER_WS_URL } from '../config';
import { webrtcService } from './webrtc';
import { filesOnConnect, filesOnPeer, handleFileSignal } from './files';
import { unshareFile } from './files/sharing';
import { getDeviceId } from './deviceId';
import { usePresenceStore } from '../stores/usePresenceStore';
import {
  addRunningPoll,
  removeRunningPoll,
  syncRunningPolls,
  updateRunningPoll,
} from '../stores/useRunningPollStore';
import { receiveNameStyle, syncNameStyles } from './nameStyles';
import { announceProfiles, handleProfileSignal, syncOwnName } from './profiles';
import { screenShareTransport } from './screenShare/transport';
import { botManager } from './bots/BotManager';
import { announceMessage } from './messageAlerts';
import { Heartbeat } from './heartbeat';
import { forgetKeyTask, receiveGroupKeys, requestGroupKeys } from './groupKeys';
import { Inbox } from './inbox';
import { openLockedMessages } from './lockedMessages';
import { openEdit, openMessages, openRunningPolls } from './sealedMessages';
import { Outbox } from './outbox';
import { signingTime, syncServerClock } from './serverClock';

type ClientVoiceStatePayloadState = Omit<ClientVoiceStatePayload, 'channelId'>;

interface ManagedSocket {
  groupId: string;
  ws: WebSocket;
  heartbeat: Heartbeat;
  reconnectTimeout: ReturnType<typeof setTimeout> | null;
  reconnectAttempt: number;
  isIntentionallyClosed: boolean;
  isAuthenticated: boolean;
  pendingQueue: WsEnvelope[];
  inbox: Inbox<WsEnvelope>;
}

const MAX_RECONNECT_DELAY_MS = 30_000;
/** A server that refuses who we are will not change its mind within seconds. */
const MAX_REFUSED_DELAY_MS = 5 * 60_000;

/** Errors about the connection itself; the user can do nothing about them. */
const SILENT_ERRORS = new Set([
  'AUTH_FAILED',
  'INVALID_JSON',
  'NOT_A_MEMBER',
  'UNAUTHORIZED',
  'UNKNOWN_EVENT',
]);

/** Goes through decryption in any case: only that may say that a message was encrypted. */
const MAYBE_SEALED = new Set<string>([
  WsServerEvents.KEYS_STATE,
  WsServerEvents.MSG_NEW,
  WsServerEvents.HISTORY_DATA,
  WsServerEvents.THREAD_DATA,
]);

const NOT_CONNECTED = 'Bağlantı yok, işlem yapılamadı.';

const toChannelName = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, '-');

class EchoWebSocketService {
  private activeGroupId: string | null = null;
  private sockets: Map<string, ManagedSocket> = new Map();
  /** People who joined our channel but cannot be heard yet; their sound follows then. */
  private readonly unheardJoins = new Set<string>();
  private lastTypingSentTime = 0;

  readonly outbox = new Outbox(
    (message) =>
      message.groupId !== null &&
      this.isConnected(message.groupId) &&
      this.seal(message.groupId, message),
  );

  private async seal(groupId: string, message: OutgoingMessage): Promise<() => boolean> {
    const { id, conversationId: channelId, content, replyTo, threadId, ...rest } = message;
    const sealed = await this.sealBody({ ...rest, groupId, channelId, text: content });
    const event = { channelId, replyTo, threadId, ...sealed };
    return () =>
      this.isConnected(groupId) && this.sendToGroup(groupId, WsClientEvents.MSG_SEND, event, id);
  }

  private sealBody(draft: Omit<GroupDraft, 'authorId'>): ReturnType<typeof sealForGroupChat> {
    const authorId = useAuthStore.getState().identity?.userId ?? '';
    return sealForGroupChat({ ...draft, authorId }, () =>
      this.sendToGroup(draft.groupId, WsClientEvents.KEYS_FETCH, { needsNew: true }),
    );
  }

  /** Stays connected to every group, so that messages in groups nobody looks at arrive as well. */
  keepConnected(groupIds: string[]): void {
    for (const groupId of groupIds) {
      if (!this.sockets.has(groupId)) this.initSocket(groupId);
    }
    for (const groupId of [...this.sockets.keys()]) {
      if (!groupIds.includes(groupId)) this.closeSocket(groupId);
    }
  }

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
      heartbeat: new Heartbeat(
        () => {
          if (socket.readyState === WebSocket.OPEN) socket.send('ping');
        },
        () => this.replaceDeadSocket(managed),
      ),
      reconnectTimeout: null,
      reconnectAttempt: prev ? prev.reconnectAttempt : 0,
      isIntentionallyClosed: false,
      isAuthenticated: false,
      pendingQueue: [],
      inbox: new Inbox((envelope) => {
        if (this.sockets.get(groupId) === managed) this.handleEvent(groupId, envelope);
      }),
    };
    this.sockets.set(groupId, managed);

    socket.onopen = async () => {
      if (this.sockets.get(groupId) !== managed) return;

      // Perform auth signature immediately
      try {
        const timestamp = await signingTime();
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
            presence: usePresenceStore.getState().mode,
            appVersion: await appVersion(),
          },
        };
        socket.send(JSON.stringify(authPayload));

        if (this.sockets.get(groupId) === managed) managed.heartbeat.start();
      } catch (err) {
        console.error(`Failed to sign auth for WebSocket (${groupId}):`, err);
        socket.close(4001, 'Auth sign failed');
      }
    };

    socket.onmessage = (event) => {
      if (this.sockets.get(groupId) !== managed) return;
      managed.heartbeat.heard();
      if (event.data === 'pong') return; // Pong reply from DO hibernation auto-response

      try {
        const envelope: WsEnvelope = JSON.parse(event.data);
        const isEncrypted = MAYBE_SEALED.has(envelope.t) || event.data.includes(SEALED_PREFIX);
        managed.inbox.push(envelope, isEncrypted ? () => this.open(groupId, envelope) : null);
      } catch (err) {
        console.warn(`Failed to parse incoming WS message (${groupId}):`, err);
      }
    };

    // A connection that was replaced still reports its end, which says nothing about the new one.
    socket.onclose = (event) => {
      if (this.sockets.get(groupId) !== managed) return;
      this.cleanupSocketTimers(managed);
      managed.isAuthenticated = false;
      this.outbox.pause(groupId);

      if (groupId === this.activeGroupId) {
        useChatStore.getState().setConnectionStatus('disconnected');
      }

      if (managed.isIntentionallyClosed) {
        this.sockets.delete(groupId);
      } else if (event.code === 4003) {
        // The group itself says that it is gone or that we are not a member.
        // The reason may have arrived just before, and still wait to be handled.
        managed.inbox.afterwards(() =>
          this.forgetGroup(groupId, 'silinmiş ya da artık üyesi değilsin'),
        );
      } else {
        const isRefused = event.code === 4001;
        // Mostly a wrong clock: the signature carries the time.
        if (isRefused) void syncServerClock();
        this.scheduleReconnect(groupId, isRefused ? MAX_REFUSED_DELAY_MS : MAX_RECONNECT_DELAY_MS);
      }
    };

    socket.onerror = (err) => {
      console.warn(`WebSocket error (${groupId}):`, err);
    };

    return managed;
  }

  /** Closing a dead socket can take minutes to be reported, so it is not waited for. */
  private replaceDeadSocket(managed: ManagedSocket): void {
    const { groupId } = managed;
    if (this.sockets.get(groupId) !== managed) return;
    console.warn(`WebSocket (${groupId}) stopped answering, connecting again.`);
    this.outbox.pause(groupId);
    this.initSocket(groupId);
  }

  private forgetGroup(groupId: string, reason?: string): void {
    const group = useChatStore.getState().groups.find((g) => g.id === groupId);
    if (useVoiceStore.getState().currentGroupId === groupId) webrtcService.leave();
    this.closeSocket(groupId);
    if (!group) return;
    useChatStore.getState().removeGroup(groupId);
    if (reason) showToast(`${group.name}: ${reason}.`);
  }

  /** The voice channel of this group we are really in, with a microphone and connections. */
  private voiceChannelIn(groupId: string): string | undefined {
    const { currentGroupId, currentChannelId } = useVoiceStore.getState();
    const isHere = currentGroupId === groupId && webrtcService.isInChannel();
    return (isHere && currentChannelId) || undefined;
  }

  /** Decrypts what an event carries. Null when nothing is left to do with it. */
  private async open(groupId: string, envelope: WsEnvelope): Promise<WsEnvelope | null> {
    switch (envelope.t) {
      case WsServerEvents.KEYS_STATE: {
        const send = (type: string, data: unknown): void => {
          this.sendToGroup(groupId, type, data);
        };
        const hasNew = await receiveGroupKeys(groupId, envelope.d, send);
        if (hasNew) await openLockedMessages(groupId);
        return null;
      }
      case WsServerEvents.MSG_NEW: {
        const [message] = await openMessages(groupId, [envelope.d as Message]);
        return { ...envelope, d: message };
      }
      case WsServerEvents.MSG_UPDATED: {
        const edit = envelope.d as { channelId: string; authorId?: string; content?: string };
        return { ...envelope, d: { ...edit, content: await openEdit(groupId, edit) } };
      }
      case WsServerEvents.HISTORY_DATA:
      case WsServerEvents.THREAD_DATA: {
        const data = envelope.d as { messages: Message[] };
        const messages = await openMessages(groupId, data.messages);
        return { ...envelope, d: { ...data, messages } };
      }
      case WsServerEvents.SNAPSHOT: {
        const snapshot = envelope.d as GroupSnapshot;
        const runningPolls = await openRunningPolls(groupId, snapshot.runningPolls ?? []);
        return { ...envelope, d: { ...snapshot, runningPolls } };
      }
      default:
        return envelope;
    }
  }

  private requestKeys(groupId: string): void {
    requestGroupKeys((type, data) => this.sendToGroup(groupId, type, data));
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
          managed.reconnectAttempt = 0;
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
          // The server forgot our stream together with the old connection.
          const { isSharing, shareSettings } = useScreenShareStore.getState();
          if (isSharing && shareSettings) {
            this.sendShareStart(
              voiceState.currentChannelId,
              shareSettings.quality,
              shareSettings.mode,
              shareSettings.hasAudio,
            );
          }
        }
        this.syncVoiceParticipants(groupId);
        this.outbox.resume(groupId);
        filesOnConnect(groupId);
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
        setRoles(groupId, snapshot.roles ?? [], snapshot.everyone);
        setGroupState('settings', groupId, snapshot.settings ?? DEFAULT_GROUP_SETTINGS);
        setGroupState('silences', groupId, snapshot.silences ?? {});
        setGroupState('photoSigs', groupId, snapshot.photoSig);

        syncRunningPolls(
          snapshot.channels.map((c) => c.id),
          snapshot.runningPolls ?? [],
        );
        requestGroupPhoto(groupId, snapshot.members);
        syncOwnName(groupId, snapshot.members);
        syncNameStyles(groupId, snapshot.members);
        announceProfiles(groupId, snapshot.members);
        // Before the history, so that its messages can be read when they arrive.
        this.requestKeys(groupId);

        if (isActive) {
          // Fetch history for first active channel
          const activeChanId = useChatStore.getState().activeChannelId;
          if (activeChanId) {
            this.fetchHistory(activeChanId);
          }
          const { activeThreadMessage } = useChatStore.getState();
          if (activeThreadMessage) {
            this.fetchThread(activeThreadMessage.channelId, activeThreadMessage.id);
          }
        }
        break;
      }

      case WsServerEvents.MSG_NEW: {
        const message = envelope.d as Message;
        chatStore.addMessage(message.channelId, message);
        if (message.poll) {
          const { id: messageId, channelId, authorId, poll, content } = message;
          const locked = isSealed(content) ? { content } : {};
          addRunningPoll({ channelId, messageId, authorId, poll, ...locked });
        }

        // Only the device that sent a command runs it, otherwise it would run several times
        const isWrittenHere = this.outbox.confirm(envelope.id);
        if (isWrittenHere && message.content.trim().startsWith('!')) {
          void botManager.handleMessage(message.content, {
            groupId,
            channelId: message.channelId,
            senderUserId: message.authorId,
            senderDisplayName: message.authorName,
          });
        }
        if (message.authorId !== useAuthStore.getState().identity?.userId) {
          void announceMessage(groupId, message);
        }
        break;
      }

      case WsServerEvents.KEYS_CHANGED: {
        this.requestKeys(groupId);
        break;
      }

      case WsServerEvents.INVITE_CREATED: {
        const { inviteCode } = envelope.d as { inviteCode: string };
        chatStore.setInviteCode(groupId, inviteCode);
        break;
      }

      case WsServerEvents.MSG_UPDATED: {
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
        break;
      }

      case WsServerEvents.MSG_DELETED: {
        const data = envelope.d as { channelId: string; messageId: string };
        const deleted = chatStore.messages[data.channelId]?.find((m) => m.id === data.messageId);
        for (const { p2pOffer } of deleted?.attachments ?? []) {
          if (p2pOffer) void unshareFile(p2pOffer.fileHash);
        }
        chatStore.deleteMessage(data.channelId, data.messageId);
        removeRunningPoll(data.messageId);
        break;
      }

      case WsServerEvents.REACT_UPDATED: {
        const data = envelope.d as {
          channelId: string;
          messageId: string;
          emoji: string;
          reactions: Record<string, string[]>;
        };
        chatStore.updateReactions(data.channelId, data.messageId, data.reactions);
        break;
      }

      case WsServerEvents.POLL_UPDATED: {
        const { channelId, messageId, poll } = envelope.d as ServerPollUpdatedPayload;
        chatStore.updatePoll(channelId, messageId, poll);
        updateRunningPoll(messageId, poll);
        break;
      }

      case WsServerEvents.HISTORY_DATA: {
        const data = envelope.d as { channelId: string; messages: Message[]; hasMore?: boolean };
        chatStore.setHistory(data.channelId, data.messages, data.hasMore ?? false);
        break;
      }

      case WsServerEvents.THREAD_DATA: {
        const data = envelope.d as {
          channelId: string;
          threadId: string;
          messages: Message[];
          hasMore: boolean;
        };
        chatStore.setThreadHistory(data.threadId, data.messages);
        break;
      }

      case WsServerEvents.TYPING_USER: {
        const data = envelope.d as { channelId: string; displayName: string };
        chatStore.setTypingUser(data.channelId, data.displayName);
        break;
      }

      case WsServerEvents.PRESENCE_CHANGED: {
        const data = envelope.d as PublicPresence & { userId: string };
        chatStore.setMemberPresence(groupId, data.userId, data);
        if (data.status === 'online') {
          requestMissingGroupPhoto(groupId, data.userId);
          filesOnPeer(groupId, data.userId);
        }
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
        if (useVoiceStore.getState().currentChannelId === data.channelId) {
          webrtcService.leave();
          showToast('Bulunduğun ses kanalı silindi.');
        }
        break;
      }

      case WsServerEvents.MEMBER_JOINED: {
        const member = envelope.d as GroupMember;
        chatStore.addMember(groupId, member);
        this.requestKeys(groupId);
        break;
      }

      case WsServerEvents.MEMBER_UPDATED: {
        const { userId, displayName, nameStyle } = envelope.d as ServerMemberUpdatedPayload;
        receiveNameStyle(userId, nameStyle);
        chatStore.renameMember(groupId, userId, displayName);
        useVoiceStore.getState().renameParticipant(userId, displayName);
        break;
      }

      case WsServerEvents.ROLES_UPDATED: {
        const update = ServerRolesUpdatedPayloadSchema.safeParse(envelope.d);
        if (!update.success) break;
        setRoles(groupId, update.data.roles, update.data.everyone);
        chatStore.setMemberRoles(groupId, update.data.memberRoles);
        break;
      }

      case WsServerEvents.GROUP_UPDATED: {
        const update = ServerGroupUpdatedPayloadSchema.safeParse(envelope.d);
        if (!update.success) break;
        chatStore.renameGroup(groupId, update.data.name);
        setGroupState('settings', groupId, update.data.settings);
        setGroupState('photoSigs', groupId, update.data.photoSig);
        break;
      }

      case WsServerEvents.CHANNEL_ORDER: {
        const order = ChannelOrderPayloadSchema.safeParse(envelope.d);
        if (order.success) chatStore.orderChannels(groupId, order.data.channelIds);
        break;
      }

      case WsServerEvents.SILENCES: {
        const update = ServerSilencesPayloadSchema.safeParse(envelope.d);
        if (update.success) setGroupState('silences', groupId, update.data.silences);
        break;
      }

      case WsServerEvents.BANS: {
        const update = ServerBansPayloadSchema.safeParse(envelope.d);
        if (update.success) setGroupState('bans', groupId, update.data.bans);
        break;
      }

      case WsServerEvents.VOICE_REMOVED: {
        const removal = ServerVoiceRemovedPayloadSchema.safeParse(envelope.d);
        if (!removal.success) break;
        if (useVoiceStore.getState().currentChannelId === removal.data.channelId) {
          webrtcService.leave();
          showToast('Bir yetkili seni ses kanalından çıkardı.');
        }
        break;
      }

      case WsServerEvents.MEMBER_LEFT: {
        const data = envelope.d as { groupId: string; userId: string };
        chatStore.removeMember(groupId, data.userId);
        this.requestKeys(groupId);
        break;
      }

      case WsServerEvents.GROUP_DELETED: {
        const { reason } = envelope.d as { reason?: 'left' | 'removed' };
        if (reason === 'left') this.forgetGroup(groupId);
        else
          this.forgetGroup(groupId, reason === 'removed' ? 'gruptan çıkarıldın' : 'grup silindi');
        break;
      }

      case WsServerEvents.VOICE_USER_JOINED: {
        const data = envelope.d as {
          channelId: string;
          userId: string;
          displayName: string;
          currentParticipants: VoiceParticipant[];
          customSound?: boolean;
          isConnecting?: boolean;
        };
        const myUserId = useAuthStore.getState().identity?.userId;
        const voiceStore = useVoiceStore.getState();
        const wasPresent = voiceStore.channelParticipants[data.channelId]?.some(
          (p) => p.userId === data.userId,
        );
        const isNewHere = !wasPresent && data.channelId === voiceStore.currentChannelId;
        // Our own sound follows when we are connected; see webrtcService.
        if (isNewHere && data.userId !== myUserId && !data.customSound) {
          if (data.isConnecting) this.unheardJoins.add(data.userId);
          else this.playJoinSound(data.userId);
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
              isConnecting: data.isConnecting,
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
            isConnecting: data.isConnecting,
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
          (p) => p.userId === data.userId && !p.isConnecting,
        );
        this.unheardJoins.delete(data.userId);
        // A late message about our own earlier connection is no news to us.
        const isOwn = data.userId === useAuthStore.getState().identity?.userId;
        if (
          wasPresent &&
          !isOwn &&
          !data.customSound &&
          data.channelId === voiceStore.currentChannelId
        ) {
          soundService.play(
            data.userId.startsWith('bot-') ? 'botLeave' : 'leave',
            undefined,
            getPeerSoundLevel(data.userId, 'personal'),
          );
        }
        voiceStore.removeChannelParticipant(data.channelId, data.userId);
        webrtcService.handleUserLeft(data.channelId, data.userId);
        if (data.channelId === voiceStore.currentChannelId) {
          screenShareTransport.dropViewer(data.userId);
        }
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
          playingEffect?: boolean;
          isConnecting?: boolean;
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
          playingEffect: data.playingEffect,
          isConnecting: data.isConnecting,
        });
        if (!data.isConnecting && this.unheardJoins.delete(data.userId)) {
          if (data.channelId === voiceStore.currentChannelId) this.playJoinSound(data.userId);
        }
        if (
          Boolean(before?.playingSound) !== Boolean(data.playingSound) ||
          Boolean(before?.playingEffect) !== Boolean(data.playingEffect)
        ) {
          webrtcService.applyPeerGain(data.userId);
        }
        break;
      }

      case WsServerEvents.VOICE_PARTICIPANTS: {
        const data = envelope.d as {
          channelId: string;
          participants: VoiceParticipant[];
          startedAt?: number;
        };
        // Until our leave sound has ended, the server still counts us in the channel.
        const myUserId = useAuthStore.getState().identity?.userId;
        const participants = webrtcService.isLeavingChannel(data.channelId)
          ? data.participants.filter((p) => p.userId !== myUserId)
          : data.participants;
        useVoiceStore.getState().setChannelParticipants(data.channelId, participants);
        useVoiceStore.setState(({ callStarts }) => ({
          callStarts: { ...callStarts, [data.channelId]: data.startedAt },
        }));
        break;
      }

      case WsServerEvents.FILE_SIGNAL: {
        const data = envelope.d as {
          fromUserId: string;
          signal: unknown;
        };
        if (handleProfileSignal(groupId, data.fromUserId, data.signal)) break;
        handleFileSignal(groupId, data.fromUserId, data.signal);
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
        useScreenShareStore.getState().setChannelShares(data.channelId, data.shares);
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
        this.handleError(groupId, data.code, data.message, envelope.id);
        break;
      }

      case WsServerEvents.RATE_LIMITED: {
        const { retryAfterMs } = envelope.d as { retryAfterMs: number };
        if (!this.outbox.postpone(envelope.id, retryAfterMs)) {
          showToast('Çok hızlı gidiyorsun, birkaç saniye bekle.');
        }
        break;
      }
    }
  }

  private handleError(groupId: string, code: string, message: string, id?: string): void {
    console.warn(`Server error (${groupId}):`, code, message);
    if (this.outbox.refuse(id, message) || SILENT_ERRORS.has(code)) return;
    const isJoinRefused = ['VOICE_CHANNEL_FULL', 'CHANNEL_NOT_FOUND', 'VOICE_FORBIDDEN'].includes(
      code,
    );
    if (isJoinRefused && useVoiceStore.getState().currentGroupId === groupId) {
      webrtcService.joinRefused();
    }
    showToast(message);
  }

  sendMusicAction(action: MusicAction): void {
    this.act(action.channelId, WsClientEvents.MUSIC_ACTION, action);
  }

  sendMessage(
    channelId: string,
    content: string,
    replyTo?: string,
    attachments?: Attachment[],
    threadId?: string,
    quote?: string,
  ): void {
    const trimmed = content.trim();
    const groupId = this.groupOf(channelId);
    if (!groupId || (!trimmed && !attachments?.length)) return;
    this.outbox.send({
      groupId,
      conversationId: channelId,
      threadId: threadId ?? null,
      content: trimmed,
      replyTo: replyTo ?? null,
      quote,
      attachments: attachments ?? [],
    });
  }

  /** Older servers know no polls and pass the text on. */
  sendPoll(channelId: string, poll: PollDraft): void {
    const groupId = this.groupOf(channelId);
    if (!groupId) return;
    this.outbox.send({
      groupId,
      conversationId: channelId,
      threadId: null,
      content: pollText(poll),
      replyTo: null,
      attachments: [],
      poll,
    });
  }

  /** Replaces our vote; without answers it is taken back. */
  votePoll(channelId: string, messageId: string, answers: number[]): void {
    this.act(channelId, WsClientEvents.POLL_VOTE, { channelId, messageId, answers });
  }

  endPoll(channelId: string, messageId: string): void {
    this.act(channelId, WsClientEvents.POLL_END, { channelId, messageId });
  }

  /** The pictures and the quote are part of what is encrypted, so they are written again. */
  async editMessage(message: Message, text: string): Promise<void> {
    const { id: messageId, channelId, attachments, replyToContent } = message;
    const groupId = this.groupOf(channelId);
    if (!groupId || !text.trim()) return;
    const quote = replyToContent?.slice(0, 100);
    try {
      const draft = { groupId, channelId, text: text.trim(), attachments, quote };
      const { content } = await this.sealBody(draft);
      this.act(channelId, WsClientEvents.MSG_EDIT, { channelId, messageId, content });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Mesaj düzenlenemedi.');
    }
  }

  deleteMessage(channelId: string, messageId: string): void {
    this.act(channelId, WsClientEvents.MSG_DELETE, {
      channelId,
      messageId,
    });
  }

  addReaction(channelId: string, messageId: string, emoji: string): void {
    this.act(channelId, WsClientEvents.REACT_ADD, {
      channelId,
      messageId,
      emoji,
    });
  }

  removeReaction(channelId: string, messageId: string, emoji: string): void {
    this.act(channelId, WsClientEvents.REACT_REMOVE, {
      channelId,
      messageId,
      emoji,
    });
  }

  sendTyping(channelId: string): void {
    const now = Date.now();
    if (now - this.lastTypingSentTime < 3000) return; // En fazla 3 saniyede bir
    this.lastTypingSentTime = now;
    this.sendToChannel(channelId, WsClientEvents.TYPING, { channelId });
  }

  fetchHistory(channelId: string, before?: string): void {
    this.sendToChannel(channelId, WsClientEvents.HISTORY_FETCH, {
      channelId,
      before,
      limit: HISTORY_PAGE_SIZE,
    });
  }

  fetchThread(channelId: string, threadId: string, before?: string): void {
    this.sendToChannel(channelId, WsClientEvents.THREAD_FETCH, {
      channelId,
      threadId,
      before,
      limit: 50,
    });
  }

  createChannel(name: string, type: 'text' | 'voice', groupId = this.activeGroupId): void {
    const channel = { name: toChannelName(name), type };
    if (!groupId || !this.sendToGroup(groupId, WsClientEvents.CHANNEL_CREATE, channel)) {
      showToast(NOT_CONNECTED);
    }
  }

  /** Settings and members of a group; the answer comes back to everybody as an event. */
  changeGroup(groupId: string, type: string, change: unknown): void {
    if (!this.sendToGroup(groupId, type, change)) showToast(NOT_CONNECTED);
  }

  saveRole(groupId: string, role: ClientRoleSavePayload): void {
    this.sendToGroup(groupId, WsClientEvents.ROLE_SAVE, role);
  }

  deleteRole(groupId: string, roleId: string): void {
    this.sendToGroup(groupId, WsClientEvents.ROLE_DELETE, { roleId });
  }

  setMemberRole(groupId: string, change: ClientMemberRolePayload): void {
    this.sendToGroup(groupId, WsClientEvents.MEMBER_ROLE, change);
  }

  renameChannel(channelId: string, name: string): void {
    this.act(channelId, WsClientEvents.CHANNEL_RENAME, { channelId, name: toChannelName(name) });
  }

  deleteChannel(channelId: string): void {
    this.act(channelId, WsClientEvents.CHANNEL_DELETE, { channelId });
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

  private playJoinSound(userId: string): void {
    soundService.play(
      userId.startsWith('bot-') ? 'botJoin' : 'join',
      undefined,
      getPeerSoundLevel(userId, 'personal'),
    );
  }

  joinVoice(groupId: string, channelId: string, customSound = false): void {
    let managed = this.sockets.get(groupId);
    if (!managed || managed.ws.readyState !== WebSocket.OPEN) {
      managed = this.initSocket(groupId);
    }
    this.sendToGroup(groupId, WsClientEvents.VOICE_JOIN, {
      channelId,
      customSound,
      isConnecting: true,
    });
  }

  leaveVoice(channelId: string, targetGroupId?: string, customSound = false): void {
    const gId = targetGroupId ?? useVoiceStore.getState().currentGroupId ?? this.activeGroupId;
    if (gId) {
      this.sendToGroup(gId, WsClientEvents.VOICE_LEAVE, { channelId, customSound });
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
      isConnecting: webrtcService.isStillConnecting() || undefined,
    });
  }

  sendFileSignal(targetUserId: string, signal: unknown, groupId = this.activeGroupId): void {
    if (groupId) this.sendToGroup(groupId, WsClientEvents.FILE_SIGNAL, { targetUserId, signal });
  }

  isConnected(groupId: string): boolean {
    const managed = this.sockets.get(groupId);
    return Boolean(managed?.isAuthenticated && managed.ws.readyState === WebSocket.OPEN);
  }

  sendPresence(groupId: string, mode: PresenceMode): void {
    this.sendToGroup(groupId, WsClientEvents.PRESENCE_UPDATE, { mode });
  }

  sendNameStyle(groupId: string, style: NameStyle): void {
    this.sendToGroup(groupId, WsClientEvents.MEMBER_STYLE, style);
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

  /** The group a channel belongs to; a detached window may show another one than the open group. */
  groupOf(channelId: string): string | null {
    const { groupSnapshots } = useChatStore.getState();
    const owner = Object.values(groupSnapshots).find(({ channels }) =>
      channels.some((c) => c.id === channelId),
    );
    return owner?.group.id ?? this.activeGroupId;
  }

  private sendToChannel(channelId: string, type: string, data: unknown): boolean {
    const groupId = this.groupOf(channelId);
    return groupId !== null && this.sendToGroup(groupId, type, data);
  }

  /** Something the user just did, so they should know when it could not be done. */
  private act(channelId: string, type: string, data: unknown): void {
    if (!this.sendToChannel(channelId, type, data)) showToast(NOT_CONNECTED);
  }

  /** Returns false when the event was dropped because there is no connection. */
  private sendToGroup(groupId: string, type: string, data: unknown, id?: string): boolean {
    const managed = this.sockets.get(groupId);
    if (!managed) return false;
    const envelope: WsEnvelope = { v: 1, t: type, id, d: data };
    const { readyState } = managed.ws;

    if (readyState === WebSocket.OPEN && managed.isAuthenticated) {
      managed.ws.send(JSON.stringify(envelope));
      return true;
    }
    const isConnecting = readyState === WebSocket.CONNECTING || readyState === WebSocket.OPEN;
    if (!isConnecting || managed.pendingQueue.length >= 50) return false;
    managed.pendingQueue.push(envelope);
    return true;
  }

  private scheduleReconnect(groupId: string, maxDelayMs: number): void {
    const managed = this.sockets.get(groupId);
    if (!managed) return;

    managed.reconnectAttempt++;
    // Exponential backoff: 1s, 2s, 4s, 8s, ...
    const delay = Math.min(1000 * 2 ** (managed.reconnectAttempt - 1), maxDelayMs);
    managed.reconnectTimeout = setTimeout(() => {
      this.initSocket(groupId);
    }, delay);
  }

  private cleanupSocketTimers(managed: ManagedSocket): void {
    managed.heartbeat.stop();
    if (managed.reconnectTimeout) {
      clearTimeout(managed.reconnectTimeout);
      managed.reconnectTimeout = null;
    }
  }

  private closeSocket(groupId: string): void {
    const managed = this.sockets.get(groupId);
    if (!managed) return;
    managed.isIntentionallyClosed = true;
    forgetKeyTask(groupId);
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

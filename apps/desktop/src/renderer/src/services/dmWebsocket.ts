import { HISTORY_PAGE_SIZE, SEALED_PREFIX, WsClientEvents, WsServerEvents } from '@echo/shared';
import type { WsEnvelope, DmDeleteThreadPayload, DmMessage, DmThread } from '@echo/shared';
import { forgetConversation } from './forgetConversation';
import { useAuthStore } from '../stores/useAuthStore';
import { useDmStore } from '../stores/useDmStore';
import { SERVER_HTTP_URL, SERVER_WS_URL } from '../config';
import { useChatWindowStore } from '../stores/useChatWindowStore';
import { showToast } from '../stores/useMenuStore';
import { Heartbeat } from './heartbeat';
import { Inbox } from './inbox';
import { openDirectMessages, openPreviews } from './sealedMessages';
import { Outbox } from './outbox';
import { requireUpdate } from '../stores/useRequiredUpdateStore';
import { appVersion } from './appVersion';
import { sealForPeer } from './sealing';
import { signingTime, syncServerClock } from './serverClock';
import { getSignedAuthHeaders } from './signedFetch';
import { checkAfterReconnect, handleAnnouncedRelease } from './updates';

class DmWebSocketService {
  private ws: WebSocket | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private readonly heartbeat = new Heartbeat(
    () => {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send('ping');
    },
    () => this.replaceDeadSocket(),
  );
  private reconnectAttempt = 0;
  private readonly inbox = new Inbox<WsEnvelope>((envelope) => this.handleEvent(envelope));
  private isIntentionallyClosed = false;
  private hasConnectedBefore = false;

  readonly outbox = new Outbox(({ id, conversationId, content }) => {
    const { threads, activePeer } = useDmStore.getState();
    const peer =
      activePeer?.peerId === conversationId
        ? activePeer
        : threads.find((t) => t.peerId === conversationId);
    // Our other devices learn from the name and colour who the message went to.
    const recipient = peer && { peerName: peer.peerName, peerColor: peer.peerColor };
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    const myUserId = useAuthStore.getState().identity?.userId ?? '';
    return sealForPeer(myUserId, conversationId, content).then((sealed) => () => {
      const event = { toUserId: conversationId, content: sealed, ...recipient };
      return this.send(WsClientEvents.DM_SEND, event, id);
    });
  });

  connect(): void {
    const identity = useAuthStore.getState().identity;
    if (!identity) return;

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.disconnect();
    this.isIntentionallyClosed = false;
    void this.initSocket();
  }

  private async initSocket(): Promise<void> {
    const identity = useAuthStore.getState().identity;
    if (!identity) return;

    try {
      const ts = await signingTime();
      const signed = await window.echoApi?.signAuth('user', ts);
      if (!signed) {
        throw new Error('DM auth imzalama başarısız');
      }

      const params = new URLSearchParams({
        userId: signed.userId,
        pubkey: signed.pubkey,
        ts: ts.toString(),
        sig: signed.sig,
        displayName: identity.displayName,
        color: identity.avatarColor,
        appVersion: (await appVersion()) ?? '',
      });

      if (this.isIntentionallyClosed) return;
      const wsUrl = `${SERVER_WS_URL}/ws/user?${params.toString()}`;
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      let hasOpened = false;
      socket.onopen = () => {
        if (this.ws !== socket) return;
        hasOpened = true;
        this.reconnectAttempt = 0;

        // Fetch initial thread list via HTTP
        void this.refreshThreads();
        this.refreshOpenConversations();
        this.outbox.resume(null);

        this.heartbeat.start();
        if (this.hasConnectedBefore) checkAfterReconnect();
        this.hasConnectedBefore = true;
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        this.heartbeat.heard();
        if (event.data === 'pong') return;

        try {
          const envelope: WsEnvelope = JSON.parse(event.data);
          const isMessage =
            envelope.t === WsServerEvents.DM_NEW || envelope.t === WsServerEvents.HISTORY_DATA;
          const isEncrypted = isMessage || event.data.includes(SEALED_PREFIX);
          this.inbox.push(envelope, isEncrypted ? () => this.open(envelope) : null);
        } catch (err) {
          console.warn('Failed to parse incoming DM WS message:', err);
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.cleanupSocket();
        this.outbox.pause(null);
        // The server refuses the connection when our clock, and so our signature, is wrong.
        if (!hasOpened) void syncServerClock();

        if (!this.isIntentionallyClosed) {
          this.scheduleReconnect();
        }
      };

      socket.onerror = (err) => {
        console.warn('DM WebSocket error:', err);
      };
    } catch (err) {
      console.error('Failed to init DM socket:', err);
      this.scheduleReconnect();
    }
  }

  private async open(envelope: WsEnvelope): Promise<WsEnvelope> {
    if (envelope.t === WsServerEvents.DM_NEW) {
      const [message] = await openDirectMessages([envelope.d as DmMessage]);
      return { ...envelope, d: message };
    }
    if (envelope.t !== WsServerEvents.HISTORY_DATA) return envelope;
    const data = envelope.d as { messages: DmMessage[] };
    return { ...envelope, d: { ...data, messages: await openDirectMessages(data.messages) } };
  }

  private handleEvent(envelope: WsEnvelope): void {
    const myUserId = useAuthStore.getState().identity?.userId ?? '';

    switch (envelope.t) {
      case WsServerEvents.DM_NEW: {
        const msg = envelope.d as DmMessage;
        useDmStore.getState().addMessage(msg, myUserId);
        this.outbox.confirm(envelope.id);
        break;
      }
      case WsServerEvents.HISTORY_DATA: {
        const data = envelope.d as {
          peerId: string;
          messages: DmMessage[];
          hasMore: boolean;
        };
        useDmStore.getState().mergeHistory(data.peerId, data.messages, data.hasMore);
        break;
      }
      case WsServerEvents.DM_THREAD_DELETED: {
        forgetConversation((envelope.d as DmDeleteThreadPayload).peerId);
        break;
      }
      case WsServerEvents.DM_READ: {
        const data = envelope.d as { peerId: string };
        useDmStore.getState().markThreadRead(data.peerId);
        break;
      }
      case WsServerEvents.ERROR: {
        const { code, message } = envelope.d as { code: string; message: string };
        console.warn('Direct message error:', code, message);
        if (!this.outbox.refuse(envelope.id, message)) showToast(message);
        break;
      }
      case WsServerEvents.RATE_LIMITED: {
        const { retryAfterMs } = envelope.d as { retryAfterMs: number };
        this.outbox.postpone(envelope.id, retryAfterMs);
        break;
      }
      case WsServerEvents.APP_UPDATE_AVAILABLE: {
        const data = envelope.d as { version?: string; isRequired?: boolean };
        if (data.isRequired) requireUpdate();
        console.log('[Echo Updater] Server pushed update notification:', data.version);
        void handleAnnouncedRelease(data.version);
        break;
      }
      default:
        break;
    }
  }

  async refreshThreads(): Promise<void> {
    const identity = useAuthStore.getState().identity;
    if (!identity) return;

    try {
      const headers = await getSignedAuthHeaders('user-dm');
      const res = await fetch(`${SERVER_HTTP_URL}/api/users/${identity.userId}/dm-threads`, {
        headers,
      });
      if (res.ok) {
        const threads = (await res.json()) as DmThread[];
        useDmStore.getState().setThreads(await openPreviews(threads));
      }
    } catch (err) {
      console.warn('Failed to fetch DM threads:', err);
    }
  }

  sendDm(toUserId: string, content: string): void {
    this.outbox.send({
      groupId: null,
      conversationId: toUserId,
      threadId: null,
      content,
      replyTo: null,
      attachments: [],
    });
  }

  /** Messages that arrived or were deleted while we were away. */
  private refreshOpenConversations(): void {
    const { activePeer, messages } = useDmStore.getState();
    const shownId = useChatWindowStore.getState().conversationId;
    const peerIds = new Set([activePeer?.peerId, shownId && messages[shownId] ? shownId : null]);
    for (const peerId of peerIds) if (peerId) this.fetchHistory(peerId);
  }

  fetchHistory(peerId: string, before?: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.send(WsClientEvents.DM_HISTORY_FETCH, {
      peerId,
      before,
      limit: HISTORY_PAGE_SIZE,
    });
  }

  /** Returns false when there is no connection; nothing has been deleted then. */
  deleteThread(peerId: string): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.send(WsClientEvents.DM_DELETE_THREAD, { peerId });
    return true;
  }

  /** The connection carries our name, so a new name needs a new one. */
  reconnect(): void {
    this.disconnect();
    this.connect();
  }

  /** Marks a conversation as read without opening it, also for the next start. */
  dismissUnread(peerId: string): void {
    const { messages, clearUnread } = useDmStore.getState();
    clearUnread(peerId);
    this.markRead(peerId, messages[peerId]?.at(-1)?.id ?? '');
  }

  markRead(peerId: string, lastReadId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.send(WsClientEvents.DM_READ_MARK, {
      peerId,
      lastReadId,
    });
  }

  private send(t: string, d: unknown, id?: string): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ v: 1, t, id, d }));
    return true;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimeout || this.isIntentionallyClosed) return;

    const delay = Math.min(1000 * 2 ** this.reconnectAttempt, 15000);
    this.reconnectAttempt++;

    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      void this.initSocket();
    }, delay);
  }

  private cleanupSocket(): void {
    this.heartbeat.stop();
    this.ws = null;
  }

  /** Closing a dead socket can take minutes to be reported, so it is not waited for. */
  private replaceDeadSocket(): void {
    console.warn('DM WebSocket stopped answering, connecting again.');
    this.outbox.pause(null);
    this.reconnect();
  }

  disconnect(): void {
    this.isIntentionallyClosed = true;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    const { ws } = this;
    this.cleanupSocket();
    ws?.close(1000, 'Intentional close');
  }
}

export const dmWebSocketService = new DmWebSocketService();

import { WsClientEvents, WsServerEvents } from '@echo/shared';
import type { WsEnvelope, DmDeleteThreadPayload, DmMessage, DmThread } from '@echo/shared';
import { forgetConversation } from './forgetConversation';
import { useAuthStore } from '../stores/useAuthStore';
import { useDmStore } from '../stores/useDmStore';
import { SERVER_HTTP_URL, SERVER_WS_URL } from '../config';
import { getSignedAuthHeaders } from './signedFetch';

class DmWebSocketService {
  private ws: WebSocket | null = null;
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private pingInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempt = 0;
  private isIntentionallyClosed = false;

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
      const ts = Date.now();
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
      });

      const wsUrl = `${SERVER_WS_URL}/ws/user?${params.toString()}`;
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;

        // Fetch initial thread list via HTTP
        void this.refreshThreads();

        // 15s ping for hibernation
        this.pingInterval = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send('ping');
          }
        }, 15_000);
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        if (event.data === 'pong') return;

        try {
          const envelope: WsEnvelope = JSON.parse(event.data);
          this.handleEvent(envelope);
        } catch (err) {
          console.warn('Failed to parse incoming DM WS message:', err);
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.cleanupSocket();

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

  private handleEvent(envelope: WsEnvelope): void {
    const myUserId = useAuthStore.getState().identity?.userId ?? '';

    switch (envelope.t) {
      case WsServerEvents.DM_NEW: {
        const msg = envelope.d as DmMessage;
        useDmStore.getState().addMessage(msg, myUserId);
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
      case WsServerEvents.APP_UPDATE_AVAILABLE: {
        const data = envelope.d as { version?: string };
        console.log('[Echo Updater] Server pushed update notification:', data.version);
        if (window.echoApi?.checkForUpdates) {
          void window.echoApi.checkForUpdates().catch((err: unknown) => {
            console.warn('[Echo Updater] Push-triggered update check failed:', err);
          });
        }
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
        useDmStore.getState().setThreads(threads);
      }
    } catch (err) {
      console.warn('Failed to fetch DM threads:', err);
    }
  }

  sendDm(toUserId: string, content: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn('DM WS not connected');
      return;
    }

    this.send(WsClientEvents.DM_SEND, {
      toUserId,
      content,
    });
  }

  fetchHistory(peerId: string, before?: string, limit = 50): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.send(WsClientEvents.DM_HISTORY_FETCH, {
      peerId,
      before,
      limit,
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
    const { ws } = this;
    this.disconnect();
    ws?.close(1000, 'Reconnecting');
    this.connect();
  }

  markRead(peerId: string, lastReadId: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.send(WsClientEvents.DM_READ_MARK, {
      peerId,
      lastReadId,
    });
  }

  private send(t: string, d: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ v: 1, t, d }));
    }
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
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.ws = null;
  }

  disconnect(): void {
    this.isIntentionallyClosed = true;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.cleanupSocket();
    if (this.ws) {
      this.ws.close(1000, 'Intentional close');
      this.ws = null;
    }
  }
}

export const dmWebSocketService = new DmWebSocketService();

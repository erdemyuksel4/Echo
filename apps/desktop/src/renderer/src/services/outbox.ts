import {
  changeOutgoing,
  dropOutgoing,
  findOutgoing,
  useOutboxStore,
  type OutgoingMessage,
} from '../stores/useOutboxStore';

/** The server recognises a repeated message for 15 minutes; later it would appear twice. */
const RESEND_WINDOW_MS = 10 * 60_000;
const ANSWER_TIMEOUT_MS = 15_000;

type Send = () => boolean;
type NewMessage = Omit<OutgoingMessage, 'id' | 'createdAt' | 'status' | 'note'>;

/**
 * Keeps every written message until the server has confirmed it, so that a lost connection or a
 * refusal never makes one disappear unnoticed.
 */
export class Outbox {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  private readonly preparing = new Set<string>();
  private lastPrepared: Promise<void> = Promise.resolve();

  /**
   * `deliver` hands a message to the connection and returns false when there is none. One that has
   * to be encrypted first answers with what sends it then, or fails with a note for its author.
   */
  constructor(private readonly deliver: (message: OutgoingMessage) => boolean | Promise<Send>) {}

  send(message: NewMessage): void {
    const id = crypto.randomUUID();
    const outgoing: OutgoingMessage = {
      ...message,
      id,
      createdAt: performance.now(),
      status: 'sending',
    };
    useOutboxStore.setState(({ messages }) => ({ messages: [...messages, outgoing] }));
    this.attempt(id);
  }

  /** The connection is ready: everything still waiting goes out in the order it was written. */
  resume(groupId: string | null): void {
    for (const message of this.waitingFor(groupId)) {
      if (this.isTooOld(message)) this.refuse(message.id, 'Bağlantı uzun süre yoktu.');
      else this.attempt(message.id);
    }
  }

  /** Without a connection there is no answer to wait for. */
  pause(groupId: string | null): void {
    for (const message of this.waitingFor(groupId)) this.stopTimer(message.id);
  }

  /** Returns whether the message was written here, on this device. */
  confirm(id: string | undefined): boolean {
    if (!id || !findOutgoing(id)) return false;
    this.discard(id);
    return true;
  }

  refuse(id: string | undefined, note: string): boolean {
    if (!id || !findOutgoing(id)) return false;
    this.stopTimer(id);
    changeOutgoing(id, { status: 'failed', note });
    return true;
  }

  /** The server wants us to slow down; the message goes out again by itself. */
  postpone(id: string | undefined, delayMs: number): boolean {
    if (!id || !findOutgoing(id)) return false;
    changeOutgoing(id, { note: 'Çok hızlı yazdın, birazdan gönderilecek.' });
    this.startTimer(id, delayMs, () => this.attempt(id));
    return true;
  }

  retry(id: string): void {
    const message = findOutgoing(id);
    if (!message) return;
    if (this.isTooOld(message)) {
      this.discard(id);
      this.send(message);
      return;
    }
    changeOutgoing(id, { status: 'sending', note: undefined });
    this.attempt(id);
  }

  discard(id: string): void {
    this.stopTimer(id);
    dropOutgoing(id);
  }

  private attempt(id: string): void {
    this.stopTimer(id);
    const message = findOutgoing(id);
    if (message?.status !== 'sending' || this.preparing.has(id)) return;
    const result = this.deliver(message);
    if (result === true) this.awaitAnswer(id);
    else if (result !== false) this.sendWhenReady(id, result);
  }

  private awaitAnswer(id: string): void {
    this.startTimer(id, ANSWER_TIMEOUT_MS, () => this.refuse(id, 'Sunucu yanıt vermedi.'));
  }

  /** Messages are prepared at the same time, but go out in the order they were written. */
  private sendWhenReady(id: string, ready: Promise<Send>): void {
    this.preparing.add(id);
    const outcome = ready.catch((err: unknown) =>
      err instanceof Error ? err.message : 'Mesaj şifrelenemedi.',
    );
    this.lastPrepared = this.lastPrepared.then(async () => {
      const send = await outcome;
      this.preparing.delete(id);
      if (findOutgoing(id)?.status !== 'sending') return;
      if (typeof send === 'string') this.refuse(id, send);
      else if (send()) this.awaitAnswer(id);
    });
  }

  private waitingFor(groupId: string | null): OutgoingMessage[] {
    return useOutboxStore
      .getState()
      .messages.filter((m) => m.groupId === groupId && m.status === 'sending');
  }

  private isTooOld(message: OutgoingMessage): boolean {
    return performance.now() - message.createdAt > RESEND_WINDOW_MS;
  }

  private startTimer(id: string, delayMs: number, run: () => void): void {
    this.stopTimer(id);
    this.timers.set(id, setTimeout(run, delayMs));
  }

  private stopTimer(id: string): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }
}

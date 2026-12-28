const PING_INTERVAL_MS = 15_000;
/** Generous, because a screen share can fill a slow uplink for seconds. */
const REPLY_TIMEOUT_MS = 10_000;

/**
 * Notices a connection that died without a word. After a router change or sleep the socket can
 * look open for minutes, while the server has already dropped us from the voice channel.
 */
export class Heartbeat {
  private interval: ReturnType<typeof setInterval> | null = null;
  private replyTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly ping: () => void,
    private readonly onDead: () => void,
  ) {}

  start(): void {
    this.stop();
    this.interval = setInterval(() => {
      this.ping();
      this.replyTimeout ??= setTimeout(() => {
        this.stop();
        this.onDead();
      }, REPLY_TIMEOUT_MS);
    }, PING_INTERVAL_MS);
  }

  /** Anything the server sends proves that the connection works. */
  heard(): void {
    if (this.replyTimeout) clearTimeout(this.replyTimeout);
    this.replyTimeout = null;
  }

  stop(): void {
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    this.heard();
  }
}

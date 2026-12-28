import { DEFAULT_FALLBACK_ICE_SERVERS, TurnResponseSchema } from '@echo/shared';
import { SERVER_HTTP_URL } from '../config';
import { getSignedAuthHeaders } from './signedFetch';

const RELAY_TTL_MS = 60 * 60_000;
/** An answer without a relay may only mean that we are not in a group yet. */
const NO_RELAY_TTL_MS = 60_000;
/** Joining a voice channel waits for the answer, so it must not wait forever. */
const REQUEST_TIMEOUT_MS = 5_000;

const hasRelay = (servers: RTCIceServer[]): boolean =>
  servers.some((server) => [server.urls].flat().some((url) => /^turns?:/.test(url)));

/** Addresses and passwords of the relay servers. They are secrets, so they are never logged. */
class IceServersService {
  private servers: RTCIceServer[] = [...DEFAULT_FALLBACK_ICE_SERVERS] as RTCIceServer[];
  private validUntil = 0;
  private running: Promise<void> | null = null;

  getIceServers(): RTCIceServer[] {
    return [...this.servers];
  }

  async fetchIceServers(force = false): Promise<RTCIceServer[]> {
    if (force || performance.now() >= this.validUntil) {
      this.running ??= this.load().finally(() => {
        this.running = null;
      });
      await this.running;
    }
    return this.getIceServers();
  }

  private async load(): Promise<void> {
    try {
      const headers = await getSignedAuthHeaders('turn');
      const response = await fetch(`${SERVER_HTTP_URL}/api/turn`, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        console.warn(`[Echo ICE] /api/turn returned HTTP ${response.status}`);
        return;
      }
      const parsed = TurnResponseSchema.safeParse(await response.json());
      if (!parsed.success || parsed.data.iceServers.length === 0) {
        console.warn('[Echo ICE] /api/turn returned an unexpected answer');
        return;
      }
      const servers = parsed.data.iceServers as RTCIceServer[];
      this.servers = servers;
      this.validUntil = performance.now() + (hasRelay(servers) ? RELAY_TTL_MS : NO_RELAY_TTL_MS);
    } catch (err) {
      console.warn('[Echo ICE] /api/turn could not be reached:', err);
    }
  }
}

export const iceServersService = new IceServersService();

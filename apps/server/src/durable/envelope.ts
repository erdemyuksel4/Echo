import type { WsEnvelope } from '@echo/shared';
import { MAX_EVENT_LENGTH } from './rateLimits';

const MAX_CLIENT_ID_LENGTH = 64;

/** Null for anything that is not one of our events. The size is checked before it is parsed. */
export function parseEnvelope(message: string): WsEnvelope | null {
  if (message.length > MAX_EVENT_LENGTH) return null;
  let value: unknown;
  try {
    value = JSON.parse(message);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { t, id, d } = value as Record<string, unknown>;
  if (typeof t !== 'string') return null;
  const isIdValid = typeof id === 'string' && id.length > 0 && id.length <= MAX_CLIENT_ID_LENGTH;
  return { v: 1, t, id: isIdValid ? id : undefined, d };
}

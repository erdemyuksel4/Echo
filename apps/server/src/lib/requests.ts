import type { Context } from 'hono';
import { EventLimiter } from '../durable/groupPhoto';

const MAX_BODY_BYTES = 64 * 1024;

/** Undefined for a missing, broken or oversized body; every schema refuses that. */
export async function readJson(c: Context, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  if (Number(c.req.header('Content-Length') ?? 0) > maxBytes) return undefined;
  try {
    const text = await c.req.text();
    return text.length > maxBytes ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

/** Set by Cloudflare and not by the caller; empty only on a local server. */
export const clientAddress = (c: Context): string => c.req.header('CF-Connecting-IP') ?? '';

/**
 * Searches fetch a page of another site for whoever asks. This memory belongs to one running copy
 * of the Worker, so it slows misuse down and is not an exact count.
 */
export const searchLimiter = new EventLimiter(60, 60_000);

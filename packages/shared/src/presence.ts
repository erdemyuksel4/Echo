import { z } from 'zod';

/** What a person chose to show. */
export const PRESENCE_MODES = ['online', 'idle', 'busy', 'invisible'] as const;
export const PresenceModeSchema = z.enum(PRESENCE_MODES);
export type PresenceMode = z.infer<typeof PresenceModeSchema>;

export const ClientPresencePayloadSchema = z.object({ mode: PresenceModeSchema });

/** What the others see. Older apps know only `status`, so the mode comes beside it. */
export const PublicPresenceSchema = z.object({
  status: z.enum(['online', 'offline']),
  presence: z.enum(['idle', 'busy']).optional(),
});
export type PublicPresence = z.infer<typeof PublicPresenceSchema>;

/** One entry for every connection of a person; an entry without a choice counts as online. */
export function publicPresence(modes: (PresenceMode | undefined)[]): PublicPresence {
  if (modes.length === 0 || modes.includes('invisible')) return { status: 'offline' };
  if (modes.includes('busy')) return { status: 'online', presence: 'busy' };
  if (modes.every((mode) => mode === 'idle')) return { status: 'online', presence: 'idle' };
  return { status: 'online' };
}

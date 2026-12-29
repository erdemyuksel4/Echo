import { z } from 'zod';

export const VoiceSignalDataSchema = z.union([
  z.object({
    type: z.enum(['offer', 'answer']),
    sdp: z.string(),
  }),
  z.object({
    type: z.literal('candidate'),
    candidate: z.string(),
    sdpMid: z.string().nullable().optional(),
    sdpMLineIndex: z.number().nullable().optional(),
  }),
]);

export type VoiceSignalData = z.infer<typeof VoiceSignalDataSchema>;

// Client -> Server Payloads
export const ClientVoiceJoinPayloadSchema = z.object({
  channelId: z.string(),
  /** Nobody can be heard yet; a voice state without this follows as soon as that works. */
  isConnecting: z.boolean().optional(),
  /** The person's own sound is heard through their microphone, so no other one is played. */
  customSound: z.boolean().optional(),
});

export type ClientVoiceJoinPayload = z.infer<typeof ClientVoiceJoinPayloadSchema>;

export const ClientVoiceLeavePayloadSchema = z.object({
  channelId: z.string(),
  /** The person's own sound is heard through their microphone, so no other one is played. */
  customSound: z.boolean().optional(),
});

export type ClientVoiceLeavePayload = z.infer<typeof ClientVoiceLeavePayloadSchema>;

export const ClientVoiceSignalPayloadSchema = z.object({
  channelId: z.string(),
  targetUserId: z.string(),
  signal: VoiceSignalDataSchema,
  asBotId: z.string().optional(),
});

export type ClientVoiceSignalPayload = z.infer<typeof ClientVoiceSignalPayloadSchema>;

export const ClientVoiceStatePayloadSchema = z.object({
  channelId: z.string(),
  muted: z.boolean(),
  deafened: z.boolean(),
  speaking: z.boolean(),
  camera: z.boolean().optional(),
  /** The person's own join or leave sound is being sent; it is heard even while muted. */
  playingSound: z.boolean().optional(),
  /** The sound is an effect and not a join or leave sound. */
  playingEffect: z.boolean().optional(),
  isConnecting: z.boolean().optional(),
});

export type ClientVoiceStatePayload = z.infer<typeof ClientVoiceStatePayloadSchema>;

export enum UserAudioState {
  IDLE = 'idle',
  SPEAKING = 'speaking',
  MUTED = 'muted',
  DEAFENED = 'deafened',
}

export enum VoiceConnectionState {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
}

export function computeAudioState(state: {
  muted?: boolean;
  deafened?: boolean;
  speaking?: boolean;
  playingSound?: boolean;
}): UserAudioState {
  if (state.playingSound) return UserAudioState.SPEAKING;
  if (state.deafened) return UserAudioState.DEAFENED;
  if (state.muted) return UserAudioState.MUTED;
  if (state.speaking) return UserAudioState.SPEAKING;
  return UserAudioState.IDLE;
}

// Server -> Client Payloads
export const VoiceParticipantSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  muted: z.boolean().default(false),
  deafened: z.boolean().default(false),
  speaking: z.boolean().default(false),
  camera: z.boolean().default(false),
  playingSound: z.boolean().optional(),
  /** The sound is an effect and not a join or leave sound. */
  playingEffect: z.boolean().optional(),
  /** Has joined, but cannot be heard yet. The others need to know to connect; people do not. */
  isConnecting: z.boolean().optional(),
  isBot: z.boolean().optional(),
  botId: z.string().optional(),
  botType: z.string().optional(),
});

export type VoiceParticipant = z.infer<typeof VoiceParticipantSchema>;

/** Who is shown in a channel: only people who are really connected. */
export const shownParticipants = (participants: VoiceParticipant[] = []): VoiceParticipant[] =>
  participants.filter((p) => !p.isConnecting);

export const ServerVoiceUserJoinedPayloadSchema = z.object({
  channelId: z.string(),
  userId: z.string(),
  displayName: z.string(),
  currentParticipants: z.array(VoiceParticipantSchema),
  customSound: z.boolean().optional(),
});

export type ServerVoiceUserJoinedPayload = z.infer<typeof ServerVoiceUserJoinedPayloadSchema>;

export const ServerVoiceUserLeftPayloadSchema = z.object({
  channelId: z.string(),
  userId: z.string(),
  customSound: z.boolean().optional(),
});

export type ServerVoiceUserLeftPayload = z.infer<typeof ServerVoiceUserLeftPayloadSchema>;

export const ServerVoiceSignalPayloadSchema = z.object({
  channelId: z.string(),
  fromUserId: z.string(),
  signal: VoiceSignalDataSchema,
  /** Set when the signal is for a bot that the receiving client runs, not for the client itself. */
  targetBotId: z.string().optional(),
});

export type ServerVoiceSignalPayload = z.infer<typeof ServerVoiceSignalPayloadSchema>;

export const ServerVoiceStatePayloadSchema = z.object({
  channelId: z.string(),
  userId: z.string(),
  muted: z.boolean(),
  deafened: z.boolean(),
  speaking: z.boolean(),
  camera: z.boolean().default(false),
});

export type ServerVoiceStatePayload = z.infer<typeof ServerVoiceStatePayloadSchema>;

export const ServerVoiceParticipantsPayloadSchema = z.object({
  channelId: z.string(),
  participants: z.array(VoiceParticipantSchema),
  /** When the running call began, in server time. */
  startedAt: z.number().optional(),
});

export type ServerVoiceParticipantsPayload = z.infer<typeof ServerVoiceParticipantsPayloadSchema>;

// Diagnostic stats for acceptance criteria panel
export interface PeerDiagnosticsStats {
  peerId: string;
  displayName: string;
  connectionState: string;
  iceConnectionState: string;
  candidateType: 'host' | 'srflx' | 'relay' | 'unknown';
  localCandidateType?: string;
  remoteCandidateType?: string;
  rttMs: number;
  packetsLost: number;
  fractionLost: number;
  bitrateKbps: number;
  audioLevel: number;
}

// WebRTC ICE / TURN Configuration Schemas
export const IceServerSchema = z.object({
  urls: z.union([z.string(), z.array(z.string())]),
  username: z.string().optional(),
  credential: z.string().optional(),
});

export type IceServerConfig = z.infer<typeof IceServerSchema>;

export const TurnResponseSchema = z.object({
  iceServers: z.union([z.array(IceServerSchema), IceServerSchema.transform((single) => [single])]),
});

export type TurnResponse = z.infer<typeof TurnResponseSchema>;

// Verified high-reliability fallback ICE servers (Cloudflare STUN & Google STUN)
export const DEFAULT_FALLBACK_ICE_SERVERS: IceServerConfig[] = [
  {
    urls: [
      'stun:stun.cloudflare.com:3478',
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
    ],
  },
];

/** Announces a join, leave or effect sound that travels beside the voice. */
export const SoundMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), kind: z.enum(['personal', 'effects']) }),
  z.object({ type: z.literal('stop') }),
]);
export type SoundMessage = z.infer<typeof SoundMessageSchema>;

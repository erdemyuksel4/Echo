import {
  PROFILE_IMAGES,
  ProfileSchema,
  type Profile,
  type ProfileImageKind,
  type ProfileSignal,
} from '@echo/shared';
import { iceServersService } from './iceServers';

const CHUNK_BYTES = 16 * 1024;
const MAX_BUFFERED_BYTES = 512 * 1024;
/** Long enough for two large GIFs over a slow line. */
const TRANSFER_TIMEOUT_MS = 120_000;
const MAX_UPLOADS = 4;
const KINDS = ['avatar', 'background'] as const satisfies ProfileImageKind[];

export interface ReceivedProfile {
  profile: Profile;
  files: Record<ProfileImageKind, Uint8Array<ArrayBuffer> | null>;
}

type SendSignal = (signal: ProfileSignal) => void;

interface Transfer {
  peerId: string;
  connection: RTCPeerConnection;
  /** Candidates that arrived before the other side's description. */
  waiting: RTCIceCandidateInit[];
  stop: () => void;
}

/** Transfers by peer and id, so nobody can reach into a transfer with somebody else. */
const transfers = new Map<string, Transfer>();
const keyOf = (peerId: string, transferId: string): string => `${peerId}|${transferId}`;

async function openConnection(
  peerId: string,
  transferId: string,
  send: SendSignal,
  onStop: () => void,
): Promise<Transfer> {
  const iceServers = await iceServersService.fetchIceServers();
  const connection = new RTCPeerConnection({ iceServers });
  const key = keyOf(peerId, transferId);
  const timer = setTimeout(() => transfer.stop(), TRANSFER_TIMEOUT_MS);
  const transfer: Transfer = {
    peerId,
    connection,
    waiting: [],
    stop: () => {
      if (transfers.get(key) !== transfer) return;
      transfers.delete(key);
      clearTimeout(timer);
      connection.close();
      onStop();
    },
  };
  transfers.set(key, transfer);
  connection.onicecandidate = ({ candidate }) => {
    if (!candidate) return;
    const { sdpMid, sdpMLineIndex } = candidate;
    send({
      type: 'profile-candidate',
      transferId,
      candidate: { candidate: candidate.candidate, sdpMid, sdpMLineIndex },
    });
  };
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === 'failed') transfer.stop();
  };
  return transfer;
}

function join(chunks: ArrayBuffer[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(new Uint8Array(chunk), offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Asks one person for a profile. Resolves to null when they do not deliver it. */
export async function downloadProfile(
  peerId: string,
  userId: string,
  send: SendSignal,
): Promise<ReceivedProfile | null> {
  const transferId = crypto.randomUUID();
  let result: ReceivedProfile | null = null;
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const transfer = await openConnection(peerId, transferId, send, () => finish());

  transfer.connection.ondatachannel = ({ channel }) => {
    channel.binaryType = 'arraybuffer';
    let profile: Profile | null = null;
    let expected = 0;
    let received = 0;
    const chunks: ArrayBuffer[] = [];

    const complete = (): void => {
      if (!profile) return;
      const bytes = join(chunks);
      const avatarSize = profile.avatar?.size ?? 0;
      result = {
        profile,
        files: {
          avatar: profile.avatar && bytes.slice(0, avatarSize),
          background: profile.background && bytes.slice(avatarSize),
        },
      };
      transfer.stop();
    };

    channel.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
      if (typeof data === 'string') {
        // The first message is the signed profile; it says how much will follow.
        if (profile) return;
        try {
          profile = ProfileSchema.parse(JSON.parse(data));
        } catch {
          transfer.stop();
          return;
        }
        expected = KINDS.reduce((sum, kind) => sum + (profile?.[kind]?.size ?? 0), 0);
      } else {
        received += data.byteLength;
        if (!profile || received > expected) {
          transfer.stop();
          return;
        }
        chunks.push(data);
      }
      if (received === expected) complete();
    };
  };

  send({ type: 'profile-request', transferId, userId });
  await finished;
  return result;
}

/** Waits until the channel can take more without piling it up in memory. */
export const roomInBuffer = (channel: RTCDataChannel): Promise<void> =>
  new Promise((resolve) => {
    if (channel.bufferedAmount <= MAX_BUFFERED_BYTES) {
      resolve();
      return;
    }
    channel.bufferedAmountLowThreshold = MAX_BUFFERED_BYTES / 2;
    channel.addEventListener('bufferedamountlow', () => resolve(), { once: true });
    channel.addEventListener('close', () => resolve(), { once: true });
  });

/** Hands a profile to somebody who asked for it. The receiver closes the connection. */
export async function uploadProfile(
  peerId: string,
  transferId: string,
  profile: Profile,
  files: Record<ProfileImageKind, Blob | null>,
  send: SendSignal,
): Promise<void> {
  const uploads = [...transfers.values()].filter((t) => t.connection.localDescription);
  if (uploads.length >= MAX_UPLOADS || transfers.has(keyOf(peerId, transferId))) return;

  const transfer = await openConnection(peerId, transferId, send, () => undefined);
  const channel = transfer.connection.createDataChannel('profile');
  channel.onclose = () => transfer.stop();
  channel.onopen = () => {
    void (async () => {
      channel.send(JSON.stringify(profile));
      for (const kind of KINDS) {
        const bytes = await files[kind]?.arrayBuffer();
        for (let offset = 0; bytes && offset < bytes.byteLength; offset += CHUNK_BYTES) {
          await roomInBuffer(channel);
          if (channel.readyState !== 'open') return;
          channel.send(bytes.slice(offset, offset + CHUNK_BYTES));
        }
      }
    })().catch((err: unknown) => {
      console.warn('Profile could not be sent:', err);
      transfer.stop();
    });
  };
  await transfer.connection.setLocalDescription();
  const sdp = transfer.connection.localDescription?.sdp;
  if (sdp) send({ type: 'profile-offer', transferId, sdp });
}

async function acceptDescription(transfer: Transfer, type: RTCSdpType, sdp: string): Promise<void> {
  await transfer.connection.setRemoteDescription({ type, sdp });
  for (const candidate of transfer.waiting.splice(0)) {
    await transfer.connection.addIceCandidate(candidate);
  }
}

/** Offers, answers and network addresses of a running transfer. */
export async function handleTransferSignal(
  peerId: string,
  signal: Extract<
    ProfileSignal,
    { type: 'profile-offer' | 'profile-answer' | 'profile-candidate' }
  >,
  send: SendSignal,
): Promise<void> {
  const transfer = transfers.get(keyOf(peerId, signal.transferId));
  if (!transfer) return;
  const { connection } = transfer;
  try {
    if (signal.type === 'profile-candidate') {
      if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
      else transfer.waiting.push(signal.candidate);
    } else if (signal.type === 'profile-offer') {
      await acceptDescription(transfer, 'offer', signal.sdp);
      await connection.setLocalDescription();
      const sdp = connection.localDescription?.sdp;
      if (sdp) send({ type: 'profile-answer', transferId: signal.transferId, sdp });
    } else {
      await acceptDescription(transfer, 'answer', signal.sdp);
    }
  } catch (err) {
    console.warn('Profile connection failed:', err);
    transfer.stop();
  }
}

export const PROFILE_FILE_KINDS = KINDS;
export const maxBytesOf = (kind: ProfileImageKind): number => PROFILE_IMAGES[kind].maxBytes;

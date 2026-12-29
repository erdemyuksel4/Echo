import {
  isFreeToTake,
  pieceCount,
  PieceRequestSchema,
  type Attachment,
  type FileSignal,
  type FileAnswer,
  type SharedFile,
} from '@echo/shared';
import { without } from '../records';
import { isSamePeer, useFileStore, type PeerRequest } from '../../stores/useFileStore';
import { memberNameIn } from '../../stores/useChatStore';
import { showFirstRequest } from '../../stores/useTransferPanelStore';
import { alertTogether } from '../alert';
import { wsService } from '../websocket';
import { FileConnection } from './fileConnection';

/** Our own files: who may have them, and sending them. */

const MAX_UPLOADS = 3;
const CHUNK_BYTES = 64 * 1024;
const MAX_BUFFERED_BYTES = 1024 * 1024;
/** Pieces that are sent before the other side has stored the ones before. */
const WINDOW = 3;

interface Sending extends PeerRequest {
  connection: FileConnection;
}
const sending: Sending[] = [];
/** People to tell when a place becomes free. */
const waiting: PeerRequest[] = [];

const send = (share: SharedFile, peerId: string, signal: FileSignal): void =>
  wsService.sendFileSignal(peerId, signal, share.groupId);

const answer = (share: SharedFile, peerId: string, value: FileAnswer): void =>
  send(share, peerId, { type: 'file-answer', id: share.id, answer: value });

function keepShare(share: SharedFile): void {
  useFileStore.setState(({ shares }) => ({ shares: { ...shares, [share.id]: share } }));
}

/** Offers a file. Nothing is read or sent until somebody asks for it. */
export async function shareFile(file: File, groupId: string): Promise<Attachment | null> {
  const share = await window.echoApi.files.share(file, groupId);
  if (!share) return null;
  keepShare(share);
  const mimeType = file.type || 'application/octet-stream';
  return {
    id: share.id,
    name: share.name,
    size: share.size,
    mimeType,
    url: '',
    type: 'file',
    p2pOffer: { fileHash: share.id, fileSize: share.size, mimeType, isResumable: true },
  };
}

/** Stops offering a file to everybody. */
export async function unshareFile(id: string): Promise<void> {
  const share = useFileStore.getState().shares[id];
  if (!share) return;
  const people = new Set([
    ...Object.entries(share.grants).flatMap(([peer, grant]) => (grant === 'accepted' ? peer : [])),
    ...useFileStore.getState().requests.flatMap((r) => (r.id === id ? r.peerId : [])),
  ]);
  useFileStore.setState(({ shares, requests }) => ({
    shares: without(shares, id),
    requests: requests.filter((r) => r.id !== id),
  }));
  for (const entry of sending.filter((s) => s.id === id)) entry.connection.end();
  for (const peerId of people) answer(share, peerId, 'gone');
  await window.echoApi.files.unshare(id);
}

/** Our decision about one person, which can be changed at any time. */
export async function decide(request: PeerRequest, grant: 'accepted' | 'denied'): Promise<void> {
  const share = useFileStore.getState().shares[request.id];
  if (!share) return;
  const { id, peerId } = request;
  keepShare({ ...share, grants: { ...share.grants, [peerId]: grant } });
  useFileStore.setState(({ requests }) => ({
    requests: requests.filter((r) => !isSamePeer(request)(r)),
  }));
  await window.echoApi.files.grant(id, peerId, grant);
  if (grant === 'accepted') {
    send(share, peerId, { type: 'file-ready', id });
    return;
  }
  sending.find(isSamePeer(request))?.connection.end();
  answer(share, peerId, 'denied');
}

/** We are back: whoever may have a file of ours can go on. */
export function announceShares(groupId: string): void {
  for (const share of Object.values(useFileStore.getState().shares)) {
    if (share.groupId !== groupId) continue;
    for (const [peerId, grant] of Object.entries(share.grants)) {
      if (grant === 'accepted') send(share, peerId, { type: 'file-ready', id: share.id });
    }
  }
}

function handleAsk(groupId: string, peerId: string, id: string): void {
  const share = useFileStore.getState().shares[id];
  if (!share || share.groupId !== groupId) {
    wsService.sendFileSignal(peerId, { type: 'file-answer', id, answer: 'gone' }, groupId);
    return;
  }
  const request = { id, peerId };
  const grant = share.grants[peerId];
  if (grant === 'denied') return answer(share, peerId, 'denied');
  if (grant === 'accepted') return start(share, peerId);
  if (isFreeToTake(share, Date.now())) {
    // Written down, so that they can go on with a large file after the five minutes.
    const free: SharedFile = { ...share, grants: { ...share.grants, [peerId]: 'accepted' } };
    keepShare(free);
    void window.echoApi.files.grant(id, peerId, 'accepted');
    return start(free, peerId);
  }

  answer(share, peerId, 'pending');
  if (useFileStore.getState().requests.some(isSamePeer(request))) return;
  useFileStore.setState(({ requests }) => ({ requests: [...requests, request] }));
  showFirstRequest(useFileStore.getState().requests.length);
  alertTogether(
    `request:${peerId}`,
    memberNameIn(groupId, peerId),
    `${share.name} dosyanı indirmek istiyor`,
    (more) => `${more} dosyanı daha indirmek istiyor`,
  );
}

function start(share: SharedFile, peerId: string): void {
  const request = { id: share.id, peerId };
  // They ask again, so whatever there was before is of no use to them.
  sending.find(isSamePeer(request))?.connection.end();
  if (sending.length >= MAX_UPLOADS) {
    if (!waiting.some(isSamePeer(request))) waiting.push(request);
    return answer(share, peerId, 'busy');
  }
  answer(share, peerId, 'accepted');

  let channel: RTCDataChannel | null = null;
  let stored = -1;
  let restarts = 0;
  let wake: () => void = () => undefined;
  const connection = new FileConnection({
    id: share.id,
    session: crypto.randomUUID(),
    size: share.size,
    isOwner: true,
    send: (signal) => send(share, peerId, signal),
    onOpen: (opened) => {
      channel = opened;
      opened.bufferedAmountLowThreshold = MAX_BUFFERED_BYTES / 2;
      opened.onbufferedamountlow = () => wake();
    },
    onMessage: (data) => {
      if (typeof data !== 'string' || !channel) return;
      const parsed = PieceRequestSchema.safeParse(parseJson(data));
      if (!parsed.success) return connection.end();
      const isFirst = stored < 0;
      stored = parsed.data.stored;
      const percent = Math.floor((stored / pieceCount(share.size)) * 100);
      setUpload({ ...request, percent });
      if (isFirst || parsed.data.isRestart) void sendFrom(++restarts, channel);
      wake();
    },
    onEnd: () => {
      wake();
      const index = sending.indexOf(entry);
      if (index >= 0) sending.splice(index, 1);
      if (!sending.some(isSamePeer(request))) {
        useFileStore.setState(({ uploads }) => ({
          uploads: uploads.filter((u) => !isSamePeer(request)(u)),
        }));
      }
      const next = waiting.shift();
      const nextShare = next && useFileStore.getState().shares[next.id];
      if (nextShare) send(nextShare, next.peerId, { type: 'file-ready', id: next.id });
    },
  });
  const entry: Sending = { ...request, connection };
  sending.push(entry);

  const sendFrom = async (run: number, to: RTCDataChannel): Promise<void> => {
    const isCurrent = (): boolean => run === restarts && to.readyState === 'open';
    const until = async (isReady: () => boolean): Promise<void> => {
      while (isCurrent() && !isReady()) {
        await new Promise<void>((resolve) => {
          wake = resolve;
          setTimeout(resolve, 1000);
        });
      }
    };
    try {
      for (let index = stored; index < pieceCount(share.size); index++) {
        await until(() => index < stored + WINDOW);
        if (!isCurrent()) return;
        const piece = await window.echoApi.files.read(share.id, index);
        if (typeof piece === 'string') {
          answer(share, peerId, piece);
          connection.end();
          return;
        }
        if (!isCurrent()) return;
        to.send(JSON.stringify({ piece: index, hash: piece.hash }));
        for (let offset = 0; offset < piece.bytes.length; offset += CHUNK_BYTES) {
          await until(() => to.bufferedAmount < MAX_BUFFERED_BYTES);
          if (!isCurrent()) return;
          to.send(piece.bytes.subarray(offset, offset + CHUNK_BYTES));
          connection.touch();
        }
      }
    } catch (err) {
      console.warn('File transfer: sending stopped:', err);
      connection.end();
    }
  };
}

function setUpload(upload: PeerRequest & { percent: number }): void {
  useFileStore.setState(({ uploads }) => ({
    uploads: [...uploads.filter((u) => !isSamePeer(upload)(u)), upload],
  }));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Returns whether the signal was about one of our own files. */
export function handleOwnerSignal(groupId: string, peerId: string, signal: FileSignal): boolean {
  const request = { id: signal.id, peerId };
  if (signal.type === 'file-ask') {
    handleAsk(groupId, peerId, signal.id);
    return true;
  }
  if (signal.type === 'file-stop') {
    sending.find(isSamePeer(request))?.connection.end();
    useFileStore.setState(({ requests }) => ({
      requests: requests.filter((r) => !isSamePeer(request)(r)),
    }));
    return true;
  }
  if (signal.type !== 'file-sdp' && signal.type !== 'file-candidate') return false;
  const entry = sending.find(isSamePeer(request));
  if (!entry || entry.connection.session !== signal.session) return false;
  entry.connection.receive(signal);
  return true;
}

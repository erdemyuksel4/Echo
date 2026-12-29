import {
  downloadKey,
  pieceCount,
  PieceHeaderSchema,
  pieceLength,
  type Download,
  type FileRequest,
  type FileSignal,
} from '@echo/shared';
import { without } from '../records';
import { useFileStore, type DownloadStatus } from '../../stores/useFileStore';
import { alertTogether } from '../alert';
import { wsService } from '../websocket';
import { FileConnection } from './fileConnection';

/** Files of others on their way to us. */

const ANSWER_TIMEOUT_MS = 10_000;
const RETRY_MS = [3000, 10_000, 30_000, 60_000];
const MAX_BAD_PIECES = 5;

interface Attempt {
  connection: FileConnection | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  failures: number;
}
const attempts = new Map<string, Attempt>();

const downloadOf = (key: string): Download | undefined => useFileStore.getState().downloads[key];

const isWanted = (download: Download | undefined): download is Download =>
  download !== undefined && !download.isDone && !download.isPaused;

function keep(download: Download): void {
  const key = downloadKey(download);
  useFileStore.setState(({ downloads }) => ({ downloads: { ...downloads, [key]: download } }));
}

function setStatus(key: string, status: DownloadStatus | null): void {
  useFileStore.setState(({ statuses, speeds }) => ({
    statuses: status ? { ...statuses, [key]: status } : without(statuses, key),
    speeds: status === 'running' ? speeds : without(speeds, key),
  }));
}

function attemptFor(key: string): Attempt {
  let attempt = attempts.get(key);
  if (!attempt) {
    attempt = { connection: null, timer: undefined, failures: 0 };
    attempts.set(key, attempt);
  }
  return attempt;
}

function endAttempt(key: string): void {
  const attempt = attempts.get(key);
  if (!attempt) return;
  attempts.delete(key);
  clearTimeout(attempt.timer);
  attempt.connection?.end();
}

/** Starts a download or continues it. Pressing it often changes nothing. */
export async function startDownload(request: FileRequest): Promise<void> {
  const key = downloadKey(request);
  try {
    const download = await window.echoApi.files.start(request);
    if (download === 'noSpace') return setStatus(key, 'noSpace');
    keep(download);
    if (isWanted(download) && !attempts.get(key)?.connection) ask(download);
  } catch (err) {
    console.error('File transfer: download could not start:', err);
    setStatus(key, 'failed');
  }
}

export async function pauseDownload(key: string): Promise<void> {
  const download = downloadOf(key);
  if (!download) return;
  keep({ ...download, isPaused: true });
  tellStop(download);
  endAttempt(key);
  setStatus(key, null);
  const paused = await window.echoApi.files.pause(key);
  if (paused) keep(paused);
}

/** Also deletes what has arrived of it. A finished file stays. */
export async function cancelDownload(key: string): Promise<void> {
  const download = downloadOf(key);
  if (!download) return;
  tellStop(download);
  useFileStore.setState(({ downloads }) => ({ downloads: without(downloads, key) }));
  endAttempt(key);
  setStatus(key, null);
  await window.echoApi.files.cancel(key);
}

function tellStop({ id, peerId, groupId, isDone }: Download): void {
  if (!isDone) wsService.sendFileSignal(peerId, { type: 'file-stop', id }, groupId);
}

function ask(download: Download): void {
  const { id, peerId, groupId } = download;
  const key = downloadKey(download);
  const attempt = attemptFor(key);
  clearTimeout(attempt.timer);
  if (!wsService.isConnected(groupId)) return setStatus(key, 'offline');
  setStatus(key, 'asking');
  wsService.sendFileSignal(peerId, { type: 'file-ask', id }, groupId);
  // No answer: they are away. They tell us when they are back.
  attempt.timer = setTimeout(() => setStatus(key, 'offline'), ANSWER_TIMEOUT_MS);
}

function retryLater(key: string): void {
  const attempt = attemptFor(key);
  clearTimeout(attempt.timer);
  const delay = RETRY_MS[Math.min(attempt.failures++, RETRY_MS.length - 1)];
  attempt.timer = setTimeout(() => {
    const download = downloadOf(key);
    if (isWanted(download) && !attempt.connection) ask(download);
  }, delay);
}

/** Continues what was interrupted, when we or the owner of a file are back. */
export function resumeDownloads(groupId: string, peerId?: string): void {
  for (const [key, download] of Object.entries(useFileStore.getState().downloads)) {
    if (!isWanted(download) || download.groupId !== groupId) continue;
    if (peerId !== undefined && download.peerId !== peerId) continue;
    if (!attempts.get(key)?.connection) ask(download);
  }
}

/** Stops for a reason that does not pass by itself. */
async function block(key: string, status: DownloadStatus): Promise<void> {
  const download = downloadOf(key);
  if (!download) return;
  keep({ ...download, isPaused: true });
  endAttempt(key);
  setStatus(key, status);
  await window.echoApi.files.pause(key);
}

function connect(download: Download, session: string): FileConnection {
  const { id, peerId, groupId, size } = download;
  const key = downloadKey(download);
  const attempt = attemptFor(key);
  const previous = attempt.connection;
  attempt.connection = null;
  previous?.end();
  clearTimeout(attempt.timer);
  setStatus(key, 'connecting');

  let incoming: { index: number; hash: string; bytes: Uint8Array; filled: number } | null = null;
  let isSkipping = false;
  let badPieces = 0;
  let writing = Promise.resolve();
  let measuredAt = performance.now();
  let measuredBytes = 0;
  let channel: RTCDataChannel | null = null;

  const request = (stored: number, isRestart: boolean): void => {
    if (channel?.readyState === 'open') channel.send(JSON.stringify({ stored, isRestart }));
  };
  const store = async (index: number, hash: string, bytes: Uint8Array): Promise<void> => {
    if (attempt.connection !== connection || isSkipping) return;
    const next = await window.echoApi.files.write(key, index, bytes, hash);
    if (attempt.connection !== connection) return;
    if (!next) {
      if (++badPieces > MAX_BAD_PIECES) return void (await block(key, 'failed'));
      isSkipping = true;
      const stored = downloadOf(key)?.stored ?? 0;
      return request(stored, true);
    }
    attempt.failures = 0;
    keep(next);
    request(next.stored, false);
    if (!next.isDone) return;
    endAttempt(key);
    setStatus(key, null);
    alertTogether('done', 'Dosya indi', next.name, (more) => `${more} dosya daha indi`);
  };

  const connection = new FileConnection({
    id,
    session,
    size,
    isOwner: false,
    send: (signal) => wsService.sendFileSignal(peerId, signal, groupId),
    onOpen: (opened) => {
      channel = opened;
      setStatus(key, 'running');
      request(downloadOf(key)?.stored ?? 0, false);
    },
    onMessage: (data) => {
      if (typeof data === 'string') {
        const header = PieceHeaderSchema.safeParse(parseJson(data));
        const length = header.success ? pieceLength(size, header.data.piece) : 0;
        if (!header.success || length === 0) return connection.end();
        const { piece: index, hash } = header.data;
        // After a bad piece everything is dropped until it comes again.
        if (index === (downloadOf(key)?.stored ?? 0)) isSkipping = false;
        incoming = { index, hash, bytes: new Uint8Array(length), filled: 0 };
        return;
      }
      if (!incoming || incoming.filled + data.byteLength > incoming.bytes.length) return;
      incoming.bytes.set(new Uint8Array(data), incoming.filled);
      incoming.filled += data.byteLength;
      measuredBytes += data.byteLength;
      const elapsed = performance.now() - measuredAt;
      if (elapsed > 1000) {
        const speed = (measuredBytes / elapsed) * 1000;
        useFileStore.setState(({ speeds }) => ({ speeds: { ...speeds, [key]: speed } }));
        measuredAt = performance.now();
        measuredBytes = 0;
      }
      if (incoming.filled < incoming.bytes.length) return;
      const { index, hash, bytes } = incoming;
      incoming = null;
      writing = writing
        .then(() => store(index, hash, bytes))
        .catch((err: unknown) => {
          console.error('File transfer: a piece could not be stored:', err);
          void block(key, 'failed');
        });
    },
    onEnd: (hadConnected) => {
      if (attempt.connection !== connection) return;
      attempt.connection = null;
      void window.echoApi.files.rest(key);
      if (attempts.get(key) !== attempt || !isWanted(downloadOf(key))) return;
      setStatus(key, hadConnected ? 'offline' : 'noDirect');
      retryLater(key);
    },
  });
  attempt.connection = connection;
  return connection;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Only somebody we are getting this very file from is listened to. */
export function handleDownloadSignal(peerId: string, signal: FileSignal): void {
  const key = downloadKey({ peerId, id: signal.id });
  const download = downloadOf(key);
  if (!download || download.isDone) return;
  const attempt = attempts.get(key);

  if (signal.type === 'file-ready') {
    const wasDenied = useFileStore.getState().statuses[key] === 'denied';
    if (wasDenied) void startDownload(download);
    else if (isWanted(download) && !attempt?.connection) ask(download);
    return;
  }
  if (signal.type === 'file-answer') {
    const { answer } = signal;
    if (!isWanted(download)) return;
    if (attempt) clearTimeout(attempt.timer);
    if (answer === 'denied' || answer === 'gone' || answer === 'changed') void block(key, answer);
    else setStatus(key, answer === 'accepted' ? 'connecting' : answer);
    // Accepted, but the offer that follows could get lost.
    if (answer === 'accepted') retryLater(key);
    return;
  }
  if (!isWanted(download)) return;
  if (signal.type === 'file-sdp' && signal.sdp.type === 'offer') {
    connect(download, signal.session).receive(signal);
  } else if (signal.type === 'file-candidate') {
    if (attempt?.connection?.session === signal.session) attempt.connection.receive(signal);
  }
}

export const percentOf = ({ stored, size }: Download): number =>
  Math.floor((stored / pieceCount(size)) * 100);

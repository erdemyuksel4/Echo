import type { Attachment } from '@echo/shared';
import { iceServersService } from './iceServers';
import { roomInBuffer } from './profileTransfer';
import { wsService } from './websocket';

const CHUNK_BYTES = 16 * 1024;
/** Received parts move into a Blob this often; the browser keeps large Blobs on disk. */
const PARTS_PER_BLOB = 1024;
/** A transfer in which nothing has moved for this long is given up. */
const STALL_TIMEOUT_MS = 30_000;
const MAX_UPLOADS = 6;
const END_MARK = 'EOF';

export interface P2PTransferProgress {
  offerId: string;
  status: 'idle' | 'connecting' | 'transferring' | 'completed' | 'error';
  progress: number; // 0 - 100
  bytesTransferred: number;
  totalBytes: number;
  error?: string;
}

export interface FileDownload {
  /** The group both are in; it carries the signals. */
  groupId: string;
  /** Who shares the file. */
  peerId: string;
  offerId: string;
  fileHash: string;
  name: string;
  size: number;
  mimeType: string;
}

/** Versions since 0.1.x understand these; neither names nor shapes may change. */
interface FileSignal {
  type: 'request-file' | 'offer' | 'answer' | 'candidate' | 'error';
  offerId: string;
  fileHash?: string;
  sdp?: RTCSessionDescriptionInit | null;
  candidate?: RTCIceCandidateInit;
  error?: string;
}

interface Transfer {
  isUpload: boolean;
  connection: RTCPeerConnection;
  /** Addresses that arrived before the other side's description. */
  waiting: RTCIceCandidateInit[];
  send: (signal: Omit<FileSignal, 'offerId'>) => void;
  /** Something moved, so the transfer is alive. */
  touch: () => void;
  stop: (error?: string) => void;
}

type ProgressListener = (progress: P2PTransferProgress) => void;

async function hashOf(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

class P2PFileTransferService {
  private readonly sharedFiles = new Map<string, File>(); // fileHash -> File
  /** By person and offer, so nobody can reach into a transfer with somebody else. */
  private readonly transfers = new Map<string, Transfer>();
  private readonly listeners = new Set<ProgressListener>();
  private readonly progress = new Map<string, P2PTransferProgress>();

  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getProgress(offerId: string): P2PTransferProgress | undefined {
    return this.progress.get(offerId);
  }

  /** Files are only offered until the app closes. */
  isShared(fileHash: string): boolean {
    return this.sharedFiles.has(fileHash);
  }

  async registerFileForSharing(file: File): Promise<Attachment> {
    const fileHash = await hashOf(file);
    const mimeType = file.type || 'application/octet-stream';
    this.sharedFiles.set(fileHash, file);
    return {
      id: crypto.randomUUID(),
      name: file.name,
      size: file.size,
      mimeType,
      url: '',
      type: 'file',
      p2pOffer: { fileHash, fileSize: file.size, mimeType },
    };
  }

  async startDownload(file: FileDownload): Promise<void> {
    const { groupId, peerId, offerId, size: totalBytes } = file;
    let received = 0;
    const report = (status: P2PTransferProgress['status'], error?: string): void => {
      const progress =
        totalBytes > 0 ? Math.min(100, Math.floor((received / totalBytes) * 100)) : 0;
      const state = { offerId, status, progress, bytesTransferred: received, totalBytes, error };
      this.progress.set(offerId, state);
      this.listeners.forEach((listener) => listener(state));
    };
    report('connecting');
    const transfer = await this.open(groupId, peerId, offerId, false, (error) => {
      if (error) report('error', error);
    });

    transfer.connection.ondatachannel = ({ channel }) => {
      channel.binaryType = 'arraybuffer';
      let parts: BlobPart[] = [];
      let lastPercent = -1;

      const finish = async (): Promise<void> => {
        const blob = new Blob(parts, { type: file.mimeType });
        if (blob.size !== totalBytes) {
          transfer.stop('Dosya eksik geldi, tekrar dene.');
          return;
        }
        transfer.stop();
        if ((await hashOf(blob)).toLowerCase() !== file.fileHash.toLowerCase()) {
          report('error', 'Dosya bozuk geldi, kaydedilmedi.');
          return;
        }
        saveFile(blob, file.name);
        report('completed');
      };

      channel.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
        transfer.touch();
        if (typeof data === 'string') {
          if (data === END_MARK) {
            void finish().catch(() => report('error', 'Dosya kaydedilemedi.'));
          }
          return;
        }
        received += data.byteLength;
        if (received > totalBytes) {
          transfer.stop('Gelen dosya beklenenden büyük, kaydedilmedi.');
          return;
        }
        parts.push(data);
        if (parts.length >= PARTS_PER_BLOB) parts = [new Blob(parts)];
        const percent = Math.floor((received / totalBytes) * 100);
        if (percent !== lastPercent) report('transferring');
        lastPercent = percent;
      };
      channel.onclose = () => transfer.stop('Bağlantı koptu, tekrar dene.');
    };

    transfer.send({ type: 'request-file', fileHash: file.fileHash });
  }

  async handleSignal(groupId: string, peerId: string, rawSignal: unknown): Promise<void> {
    const signal = rawSignal as FileSignal | null;
    if (typeof signal?.offerId !== 'string') return;
    if (signal.type === 'request-file') {
      await this.upload(groupId, peerId, signal.offerId, String(signal.fileHash));
      return;
    }

    const transfer = this.transfers.get(`${peerId}|${signal.offerId}`);
    if (!transfer) return;
    const { connection, isUpload } = transfer;
    try {
      if (signal.type === 'candidate' && signal.candidate) {
        if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
        else transfer.waiting.push(signal.candidate);
      } else if (signal.type === 'offer' && signal.sdp && !isUpload) {
        await this.acceptDescription(transfer, signal.sdp);
        await connection.setLocalDescription();
        transfer.send({ type: 'answer', sdp: connection.localDescription });
      } else if (signal.type === 'answer' && signal.sdp && isUpload) {
        await this.acceptDescription(transfer, signal.sdp);
      } else if (signal.type === 'error') {
        transfer.stop(typeof signal.error === 'string' ? signal.error : 'Dosya aktarılamadı.');
      }
    } catch (err) {
      console.warn('File connection failed:', err);
      transfer.stop('Bağlantı kurulamadı, tekrar dene.');
    }
  }

  /** Files we offer are read from memory, so others can only get them while Echo keeps running. */
  isInUse(): boolean {
    return this.sharedFiles.size > 0 || this.transfers.size > 0;
  }

  private async upload(
    groupId: string,
    peerId: string,
    offerId: string,
    fileHash: string,
  ): Promise<void> {
    const file = this.sharedFiles.get(fileHash);
    const uploads = [...this.transfers.values()].filter((t) => t.isUpload);
    if (!file || uploads.length >= MAX_UPLOADS) {
      const error = file
        ? 'Dosyayı şu anda çok kişi indiriyor, birazdan tekrar dene.'
        : 'Dosya artık paylaşılmıyor.';
      wsService.sendFileSignal(peerId, { type: 'error', offerId, error }, groupId);
      return;
    }

    const transfer = await this.open(groupId, peerId, offerId, true, () => undefined);
    const channel = transfer.connection.createDataChannel('file-transfer', { ordered: true });
    channel.onclose = () => transfer.stop();
    channel.onopen = () => {
      void (async () => {
        for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
          // Read only what fits into the buffer, so a large file is never in memory as a whole.
          await roomInBuffer(channel);
          const chunk = await file.slice(offset, offset + CHUNK_BYTES).arrayBuffer();
          if (channel.readyState !== 'open') return;
          channel.send(chunk);
          transfer.touch();
        }
        channel.send(END_MARK);
      })().catch((err: unknown) => {
        console.warn('File could not be sent:', err);
        transfer.stop();
      });
    };
    await transfer.connection.setLocalDescription();
    transfer.send({ type: 'offer', sdp: transfer.connection.localDescription });
  }

  private async open(
    groupId: string,
    peerId: string,
    offerId: string,
    isUpload: boolean,
    onStop: (error?: string) => void,
  ): Promise<Transfer> {
    const key = `${peerId}|${offerId}`;
    const iceServers = await iceServersService.fetchIceServers();
    this.transfers.get(key)?.stop();

    const connection = new RTCPeerConnection({ iceServers });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const transfer: Transfer = {
      isUpload,
      connection,
      waiting: [],
      send: (signal) => wsService.sendFileSignal(peerId, { ...signal, offerId }, groupId),
      touch: () => {
        clearTimeout(timer);
        timer = setTimeout(
          () => transfer.stop('Karşı taraf yanıt vermiyor. Çevrimiçi olduğunda tekrar dene.'),
          STALL_TIMEOUT_MS,
        );
      },
      stop: (error) => {
        if (this.transfers.get(key) !== transfer) return;
        this.transfers.delete(key);
        clearTimeout(timer);
        connection.close();
        onStop(error);
      },
    };
    this.transfers.set(key, transfer);
    transfer.touch();
    connection.onicecandidate = ({ candidate }) => {
      if (candidate) transfer.send({ type: 'candidate', candidate: candidate.toJSON() });
    };
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === 'failed') {
        transfer.stop('Bağlantı kurulamadı, tekrar dene.');
      }
    };
    return transfer;
  }

  private async acceptDescription(
    transfer: Transfer,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    await transfer.connection.setRemoteDescription(description);
    for (const candidate of transfer.waiting.splice(0)) {
      await transfer.connection.addIceCandidate(candidate);
    }
  }
}

export const p2pFileTransferService = new P2PFileTransferService();

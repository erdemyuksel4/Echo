import { create } from 'zustand';
import type { Download, SharedFile } from '@echo/shared';

/** What a download is doing right now; what is stored of it is in the download itself. */
export type DownloadStatus =
  | 'asking'
  | 'pending'
  | 'busy'
  | 'connecting'
  | 'running'
  | 'offline'
  | 'noDirect'
  | 'denied'
  | 'gone'
  | 'changed'
  | 'noSpace'
  | 'failed';

/** Somebody who wants a file of ours. */
export interface PeerRequest {
  id: string;
  peerId: string;
}

export interface Upload extends PeerRequest {
  /** 0 to 100 */
  percent: number;
}

interface FileState {
  shares: Record<string, SharedFile>;
  downloads: Record<string, Download>;
  statuses: Record<string, DownloadStatus>;
  /** Bytes per second of the downloads that are running. */
  speeds: Record<string, number>;
  requests: PeerRequest[];
  uploads: Upload[];
}

export const useFileStore = create<FileState>(() => ({
  shares: {},
  downloads: {},
  statuses: {},
  speeds: {},
  requests: [],
  uploads: [],
}));

export const isSamePeer =
  ({ id, peerId }: PeerRequest) =>
  (other: PeerRequest): boolean =>
    other.id === id && other.peerId === peerId;

/** True while bytes move, so that Echo does not restart for an update just then. */
export function isMovingFiles(): boolean {
  const { uploads, statuses } = useFileStore.getState();
  return uploads.length > 0 || Object.values(statuses).includes('running');
}

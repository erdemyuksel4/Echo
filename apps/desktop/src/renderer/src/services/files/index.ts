import { downloadKey, FileSignalSchema } from '@echo/shared';
import { useFileStore } from '../../stores/useFileStore';
import { handleDownloadSignal, resumeDownloads } from './downloading';
import { announceShares, handleOwnerSignal } from './sharing';

let loading: Promise<void> | null = null;

/** Reads what was shared and what was not finished when Echo closed. */
function loadFiles(): Promise<void> {
  loading ??= window.echoApi.files.list().then(({ shares, downloads }) => {
    useFileStore.setState({
      shares: Object.fromEntries(shares.map((s) => [s.id, s])),
      downloads: Object.fromEntries(downloads.map((d) => [downloadKey(d), d])),
    });
  });
  return loading;
}

const afterLoading = (work: () => void): void => {
  loadFiles()
    .then(work)
    .catch((err: unknown) => console.error('File transfer:', err));
};

export function handleFileSignal(groupId: string, peerId: string, data: unknown): void {
  const parsed = FileSignalSchema.safeParse(data);
  if (!parsed.success) return;
  const signal = parsed.data;
  afterLoading(() => {
    if (!handleOwnerSignal(groupId, peerId, signal)) handleDownloadSignal(peerId, signal);
  });
}

/** We are connected to a group again. */
export const filesOnConnect = (groupId: string): void =>
  afterLoading(() => {
    announceShares(groupId);
    resumeDownloads(groupId);
  });

/** Somebody came online. */
export const filesOnPeer = (groupId: string, peerId: string): void =>
  afterLoading(() => resumeDownloads(groupId, peerId));

import { downloadKey, type Download, type SharedFile } from '@echo/shared';
import { formatDay } from '../messageDates';

export type Transfer =
  | { kind: 'download'; key: string; time: number; download: Download }
  | { kind: 'share'; key: string; time: number; share: SharedFile };

export interface TransferSection {
  title: string;
  transfers: Transfer[];
}

/** What is unfinished comes first, then everything by day, the newest on top. */
export function groupTransfers(
  downloads: Download[],
  shares: SharedFile[],
  /** Ids of our files that are being sent right now. */
  sending: ReadonlySet<string>,
  now: number,
): TransferSection[] {
  const all: Transfer[] = [
    ...downloads.map((download) => ({
      kind: 'download' as const,
      key: downloadKey(download),
      time: download.changedAt,
      download,
    })),
    ...shares.map((share) => ({
      kind: 'share' as const,
      key: share.id,
      time: share.sharedAt,
      share,
    })),
  ].sort((a, b) => b.time - a.time);

  const sections: TransferSection[] = [];
  const put = (title: string, transfer: Transfer): void => {
    const known = sections.find((s) => s.title === title);
    if (known) known.transfers.push(transfer);
    else sections.push({ title, transfers: [transfer] });
  };
  const isRunning = (t: Transfer): boolean =>
    t.kind === 'download' ? !t.download.isDone : sending.has(t.share.id);
  for (const transfer of all.filter(isRunning)) put('Sürüyor', transfer);
  for (const transfer of all.filter((t) => !isRunning(t))) {
    put(formatDay(transfer.time, now), transfer);
  }
  return sections;
}

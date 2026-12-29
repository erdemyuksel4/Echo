import { expect, it } from 'vitest';
import type { Download, SharedFile } from '@echo/shared';
import {
  groupTransfers,
  hasRecentDownload,
  inGroup,
} from '../src/renderer/src/services/files/transferList';

const DAY = 24 * 60 * 60_000;
const NOW = new Date(2026, 11, 29, 15).getTime();

const download = (id: string, changedAt: number, isDone = true): Download => ({
  id,
  peerId: 'ada',
  groupId: 'g',
  name: id,
  size: 1,
  stored: 0,
  isPaused: false,
  isDone,
  changedAt,
});
const share = (id: string, sharedAt: number): SharedFile => ({
  id,
  groupId: 'g',
  name: id,
  size: 1,
  sharedAt,
  grants: {},
});

it('puts running files first and the rest by day, newest on top', () => {
  const sections = groupTransfers(
    [
      download('old', NOW - DAY),
      download('new', NOW - 1000),
      download('half', NOW - 9 * DAY, false),
    ],
    [share('mine', NOW - 500), share('sending', NOW - 5 * DAY)],
    new Set(['sending']),
    NOW,
  );
  expect(sections.map((s) => s.title)).toEqual(['Sürüyor', 'Bugün', 'Dün']);
  const names = sections.map((s) =>
    s.transfers.map((t) => (t.kind === 'share' ? t.share.name : t.download.name)),
  );
  expect(names).toEqual([['sending', 'half'], ['mine', 'new'], ['old']]);
});

it('keeps to one group, or takes all without one', () => {
  const files = [download('here', NOW), { ...download('there', NOW), groupId: 'other' }];
  const names = (groupId?: string | null): string[] => inGroup(files, groupId).map((f) => f.id);
  expect(names('g')).toEqual(['here']);
  expect(names()).toEqual(['here', 'there']);
  expect(names(null)).toEqual([]);
});

it('counts a download as recent for one day', () => {
  expect(hasRecentDownload([], NOW)).toBe(false);
  expect(hasRecentDownload([download('old', NOW - DAY)], NOW)).toBe(false);
  expect(hasRecentDownload([download('old', NOW - DAY), download('new', NOW - 1)], NOW)).toBe(true);
});

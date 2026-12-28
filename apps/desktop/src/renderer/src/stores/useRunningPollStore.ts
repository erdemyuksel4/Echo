import { create } from 'zustand';
import type { Poll, RunningPoll } from '@echo/shared';

/** Polls of all groups that were still running when they were last heard of, newest first. */
export const useRunningPollStore = create<{ polls: RunningPoll[] }>(() => ({ polls: [] }));

const change = (next: (polls: RunningPoll[]) => RunningPoll[]): void =>
  useRunningPollStore.setState(({ polls }) => ({ polls: next(polls) }));

/** The server's list replaces what was known about these channels. */
export function syncRunningPolls(channelIds: string[], listed: RunningPoll[]): void {
  change((polls) => [...listed, ...polls.filter((p) => !channelIds.includes(p.channelId))]);
}

export function addRunningPoll(added: RunningPoll): void {
  change((polls) => [added, ...polls.filter((p) => p.messageId !== added.messageId)]);
}

export function updateRunningPoll(messageId: string, poll: Poll): void {
  change((polls) => polls.map((p) => (p.messageId === messageId ? { ...p, poll } : p)));
}

export function removeRunningPoll(messageId: string): void {
  change((polls) => polls.filter((p) => p.messageId !== messageId));
}

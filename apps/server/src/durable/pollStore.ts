import { isSealed, isValidVote, type Poll, type PollDraft, type RunningPoll } from '@echo/shared';
import type { Sql } from './sql';

const HOUR_MS = 60 * 60_000;
/** The list goes to everybody who connects. */
const MAX_RUNNING = 20;

/** Polls that belong to messages, and who voted for what. */
export class PollStore {
  constructor(private readonly sql: Sql) {}

  prepare(): void {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS polls (
         message_id TEXT PRIMARY KEY, question TEXT NOT NULL, answers_json TEXT NOT NULL,
         is_multiple INTEGER NOT NULL, ends_at INTEGER NOT NULL
       )`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS poll_votes (
         message_id TEXT NOT NULL, user_id TEXT NOT NULL, answer INTEGER NOT NULL,
         PRIMARY KEY (message_id, user_id, answer)
       ) WITHOUT ROWID`,
    );
  }

  add(messageId: string, { question, answers, hours, isMultiple }: PollDraft, now: number): Poll {
    const endsAt = now + hours * HOUR_MS;
    this.sql.exec(
      `INSERT INTO polls (message_id, question, answers_json, is_multiple, ends_at) VALUES (?, ?, ?, ?, ?)`,
      messageId,
      question,
      JSON.stringify(answers),
      isMultiple ? 1 : 0,
      endsAt,
    );
    return { question, answers, isMultiple, endsAt, votes: answers.map(() => []) };
  }

  of(messageIds: string[]): Record<string, Poll> {
    const polls: Record<string, Poll> = {};
    if (messageIds.length === 0) return polls;
    const places = messageIds.map(() => '?').join(',');
    for (const row of this.sql.exec(
      `SELECT * FROM polls WHERE message_id IN (${places})`,
      ...messageIds,
    )) {
      const answers = JSON.parse(String(row.answers_json)) as string[];
      polls[String(row.message_id)] = {
        question: String(row.question),
        answers,
        isMultiple: Boolean(row.is_multiple),
        endsAt: Number(row.ends_at),
        votes: answers.map(() => []),
      };
    }
    const withPoll = Object.keys(polls);
    if (withPoll.length === 0) return polls;
    for (const row of this.sql.exec(
      `SELECT message_id, user_id, answer FROM poll_votes WHERE message_id IN (${withPoll.map(() => '?').join(',')})`,
      ...withPoll,
    )) {
      polls[String(row.message_id)]?.votes[Number(row.answer)]?.push(String(row.user_id));
    }
    return polls;
  }

  running(now: number): RunningPoll[] {
    const rows = [
      ...this.sql.exec(
        `SELECT m.id, m.channel_id, m.author_id, m.content FROM polls p JOIN messages m ON m.id = p.message_id
         WHERE p.ends_at > ? AND m.deleted = 0 ORDER BY m.id DESC LIMIT ${MAX_RUNNING}`,
        now,
      ),
    ];
    const polls = this.of(rows.map((row) => String(row.id)));
    return rows.flatMap((row) => {
      const messageId = String(row.id);
      const poll = polls[messageId];
      const channelId = String(row.channel_id);
      if (!poll) return [];
      const content = String(row.content);
      const running = { channelId, messageId, authorId: String(row.author_id), poll };
      return [isSealed(content) ? { ...running, content } : running];
    });
  }

  /** Replaces the person's earlier vote. Returns false when it does not count. */
  vote(messageId: string, userId: string, answers: number[], now: number): boolean {
    const poll = this.of([messageId])[messageId];
    if (!poll || now >= poll.endsAt || !isValidVote(poll, answers)) return false;
    this.sql.exec(`DELETE FROM poll_votes WHERE message_id = ? AND user_id = ?`, messageId, userId);
    for (const answer of answers) {
      this.sql.exec(
        `INSERT INTO poll_votes (message_id, user_id, answer) VALUES (?, ?, ?)`,
        messageId,
        userId,
        answer,
      );
    }
    return true;
  }

  end(messageId: string, now: number): void {
    this.sql.exec(
      `UPDATE polls SET ends_at = MIN(ends_at, ?) WHERE message_id = ?`,
      now,
      messageId,
    );
  }

  erase(messageId: string): void {
    this.sql.exec(`DELETE FROM polls WHERE message_id = ?`, messageId);
    this.sql.exec(`DELETE FROM poll_votes WHERE message_id = ?`, messageId);
  }

  /** For after the old messages were removed. */
  eraseOrphans(): void {
    for (const table of ['polls', 'poll_votes']) {
      this.sql.exec(`DELETE FROM ${table} WHERE message_id NOT IN (SELECT id FROM messages)`);
    }
  }
}

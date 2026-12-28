import { z } from 'zod';

export const POLL_QUESTION_MAX_LENGTH = 300;
export const POLL_ANSWER_MAX_LENGTH = 55;
export const POLL_MIN_ANSWERS = 2;
export const POLL_MAX_ANSWERS = 10;
/** How long a poll can run, in hours. */
export const POLL_HOURS = [1, 4, 8, 24, 72, 168, 336] as const;

const AnswerSchema = z.string().trim().min(1).max(POLL_ANSWER_MAX_LENGTH);

/** A new poll, as its author sends it. */
export const PollDraftSchema = z.object({
  question: z.string().trim().min(1).max(POLL_QUESTION_MAX_LENGTH),
  answers: z.array(AnswerSchema).min(POLL_MIN_ANSWERS).max(POLL_MAX_ANSWERS),
  hours: z.number().refine((hours) => POLL_HOURS.some((h) => h === hours)),
  isMultiple: z.boolean(),
});
export type PollDraft = z.infer<typeof PollDraftSchema>;

export const PollSchema = z.object({
  question: z.string(),
  answers: z.array(z.string()),
  isMultiple: z.boolean(),
  endsAt: z.number().int().positive(),
  /** User ids for every answer. */
  votes: z.array(z.array(z.string())),
});
export type Poll = z.infer<typeof PollSchema>;

/** A poll that people can still vote in, wherever its message is in the history. */
export const RunningPollSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  authorId: z.string(),
  poll: PollSchema,
  /** The encrypted message, when the poll itself holds no text. */
  content: z.string().optional(),
});
export type RunningPoll = z.infer<typeof RunningPollSchema>;

/** The poll as text, for apps that do not know polls and for quotes and notifications. */
export const pollText = ({ question, answers }: Pick<Poll, 'question' | 'answers'>): string =>
  [`📊 ${question}`, ...answers.map((answer, index) => `${index + 1}. ${answer}`)].join('\n');

/** The text never changes, and of an encrypted poll the server does not know it. */
export const keepPollText = (known: Poll | undefined, changed: Poll): Poll =>
  known ? { ...changed, question: known.question, answers: known.answers } : changed;

export const votersOf = (poll: Poll): Set<string> => new Set(poll.votes.flat());

/** Whether these answers can be somebody's whole vote; none takes the vote back. */
export function isValidVote(
  poll: Pick<Poll, 'answers' | 'isMultiple'>,
  answers: number[],
): boolean {
  return (
    new Set(answers).size === answers.length &&
    answers.every((answer) => answer < poll.answers.length) &&
    (poll.isMultiple || answers.length <= 1)
  );
}

export const ClientPollVotePayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  answers: z.array(z.number().int().nonnegative()).max(POLL_MAX_ANSWERS),
});
export const ClientPollEndPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
});
export const ServerPollUpdatedPayloadSchema = z.object({
  channelId: z.string(),
  messageId: z.string(),
  poll: PollSchema,
});
export type ServerPollUpdatedPayload = z.infer<typeof ServerPollUpdatedPayloadSchema>;

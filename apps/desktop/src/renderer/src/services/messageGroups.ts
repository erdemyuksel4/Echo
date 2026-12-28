const MAX_GAP_MS = 5 * 60_000;

interface GroupableMessage {
  id: string;
  createdAt: number;
  authorId?: string;
  fromUserId?: string;
  deleted?: boolean;
  replyTo?: string | null;
}

/** Whether a message belongs to the one above it, so that name and picture are not repeated. */
function continues(previous: GroupableMessage | undefined, message: GroupableMessage): boolean {
  if (!previous || previous.deleted || message.deleted || message.replyTo) return false;
  const author = message.authorId ?? message.fromUserId;
  if (author === 'system' || author !== (previous.authorId ?? previous.fromUserId)) return false;
  const gap = message.createdAt - previous.createdAt;
  const isSameDay =
    new Date(message.createdAt).toDateString() === new Date(previous.createdAt).toDateString();
  return gap < MAX_GAP_MS && isSameDay;
}

export interface MessageJoins {
  /** Shown without name and picture, attached to the message above. */
  toPrevious: boolean;
  toNext: boolean;
}

/** `breakBeforeId` is a message with a line above it. */
export function messageJoins(
  messages: readonly GroupableMessage[],
  index: number,
  breakBeforeId?: string | null,
): MessageJoins {
  const joinsAt = (i: number): boolean => {
    const message = messages[i];
    return (
      message !== undefined && message.id !== breakBeforeId && continues(messages[i - 1], message)
    );
  };
  return { toPrevious: joinsAt(index), toNext: joinsAt(index + 1) };
}

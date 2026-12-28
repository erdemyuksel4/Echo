import {
  MAX_SEALED_LENGTH,
  isSealed,
  sealedDmPlace,
  type DmMessage,
  type DmThread,
  type Message,
  type OpenRequest,
  type Poll,
  type RunningPoll,
  type SealedBody,
  type SealedPlace,
} from '@echo/shared';

/** The main process takes no more at once. */
const BATCH = 200;
/** Shown for a message whose key we do not have (yet). */
export const LOCKED_TEXT = '🔒 Şifreli mesaj. Anahtarı bekleniyor.';
const UNREADABLE_DM = '🔒 Bu şifreli mesaj açılamadı.';

/** Opens what is encrypted among the items; `read` says what and where, `apply` uses the result. */
async function openAll<Item>(
  items: Item[],
  read: (item: Item) => { place: SealedPlace; content: string } | null,
  apply: (item: Item, body: SealedBody | null) => Item,
): Promise<Item[]> {
  const requests: OpenRequest = [];
  const positions: number[] = [];
  items.forEach((item, position) => {
    const request = read(item);
    if (!request || request.content.length > MAX_SEALED_LENGTH || !isSealed(request.content))
      return;
    requests.push(request);
    positions.push(position);
  });
  if (requests.length === 0) return items;

  const opened = [...items];
  for (let start = 0; start < requests.length; start += BATCH) {
    const bodies = await window.echoApi.e2ee.open(requests.slice(start, start + BATCH));
    bodies.forEach((body, i) => {
      const position = positions[start + i]!;
      opened[position] = apply(items[position]!, body);
    });
  }
  return opened;
}

/** The server only knows how many answers a poll has, not what it asks. */
const withPollText = (poll: Poll, text: SealedBody['poll']): Poll =>
  text?.answers.length === poll.answers.length ? { ...poll, ...text } : poll;

/** Only what we have decrypted ourselves counts as encrypted, whatever the server says. */
const asPlain = <M extends { isSealed?: boolean }>(messages: M[]): M[] =>
  messages.map((message) => ({ ...message, isSealed: undefined }));

function openedMessage(message: Message, body: SealedBody): Message {
  return {
    ...message,
    content: body.text,
    attachments: body.attachments,
    replyToContent: body.quote ?? null,
    isSealed: true,
    ...(message.poll && { poll: withPollText(message.poll, body.poll) }),
  };
}

/** A message without its key stays as it is, so that it can be opened when the key arrives. */
export const openMessages = (groupId: string, messages: Message[]): Promise<Message[]> =>
  openAll(
    asPlain(messages),
    ({ channelId, authorId, content }) => ({
      place: { kind: 'group', groupId, channelId, authorId },
      content,
    }),
    (message, body) => (body ? openedMessage(message, body) : message),
  );

export const openRunningPolls = (groupId: string, polls: RunningPoll[]): Promise<RunningPoll[]> =>
  openAll(
    polls,
    ({ channelId, authorId, content }) =>
      content ? { place: { kind: 'group', groupId, channelId, authorId }, content } : null,
    (running, body) =>
      body
        ? { ...running, content: undefined, poll: withPollText(running.poll, body.poll) }
        : running,
  );

/** What changes in a message when its author has edited it. */
export async function openEdit(
  groupId: string,
  edit: { channelId: string; authorId?: string; content?: string },
): Promise<string | undefined> {
  const { channelId, authorId = '', content } = edit;
  const place = { kind: 'group', groupId, channelId, authorId } as const;
  const [text] = await openAll(
    [content],
    (sealed) => (sealed === undefined ? null : { place, content: sealed }),
    (sealed, body) => body?.text ?? sealed,
  );
  return text;
}

/** Everything needed to open a direct message is in it, so waiting would not help. */
export const openDirectMessages = (messages: DmMessage[]): Promise<DmMessage[]> =>
  openAll(
    asPlain(messages),
    ({ fromUserId, toUserId, content }) => ({
      place: { kind: 'dm', fromUserId, toUserId },
      content,
    }),
    (message, body) => ({
      ...message,
      content: body ? body.text : UNREADABLE_DM,
      attachments: body?.attachments ?? [],
      isSealed: true,
    }),
  );

export const openPreviews = (threads: DmThread[]): Promise<DmThread[]> =>
  openAll(
    threads,
    ({ lastMessagePreview: content, peerId }) => {
      const place = sealedDmPlace(content);
      const isTheirs = place && [place.fromUserId, place.toUserId].includes(peerId);
      return isTheirs ? { place, content } : null;
    },
    (thread, body) => ({
      ...thread,
      lastMessagePreview: body ? body.text.slice(0, 80) || 'Görsel veya dosya' : UNREADABLE_DM,
    }),
  );

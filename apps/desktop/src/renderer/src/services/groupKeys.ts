import {
  ServerKeysStatePayloadSchema,
  WsClientEvents,
  type ServerKeysStatePayload,
} from '@echo/shared';

type Send = (type: string, data: unknown) => void;

/** Several members are asked at once; most often the first one is done before the others start. */
const MIN_DELAY_MS = 300;
const MAX_DELAY_MS = 2500;

const tasks = new Map<string, ReturnType<typeof setTimeout>>();

export const requestGroupKeys = (send: Send): void => send(WsClientEvents.KEYS_FETCH, {});

export function forgetKeyTask(groupId: string): void {
  clearTimeout(tasks.get(groupId));
  tasks.delete(groupId);
}

/** Takes our keys and does what the group needs. Returns whether more messages can be read. */
export async function receiveGroupKeys(
  groupId: string,
  data: unknown,
  send: Send,
): Promise<boolean> {
  const parsed = ServerKeysStatePayloadSchema.safeParse(data);
  if (!parsed.success) {
    console.warn('Group keys could not be read:', parsed.error.message);
    return false;
  }
  const state = parsed.data;
  const { broken, hasNew } = await window.echoApi.e2ee.takeKeys({ groupId, keys: state.keys });
  if (broken.length > 0) send(WsClientEvents.KEYS_FETCH, { broken });

  // What the group needed before may have been done by somebody else meanwhile.
  forgetKeyTask(groupId);
  if (state.isStale || state.missing.length > 0) {
    const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    tasks.set(
      groupId,
      setTimeout(() => {
        tasks.delete(groupId);
        provide(groupId, state, send).catch((err: unknown) =>
          console.warn('Group keys could not be shared:', err),
        );
      }, delay),
    );
  }
  return hasNew;
}

async function provide(groupId: string, state: ServerKeysStatePayload, send: Send): Promise<void> {
  const { e2ee } = window.echoApi;
  if (state.missing.length > 0) {
    const shared = await e2ee.shareKeys({ groupId, missing: state.missing });
    if (shared) send(WsClientEvents.KEYS_SHARE, shared);
  }
  if (state.isStale) {
    const created = await e2ee.createKey({
      groupId,
      epoch: state.epoch + 1,
      holders: state.holders,
    });
    if (created) send(WsClientEvents.KEYS_PUBLISH, created);
  }
}

import { beforeEach, describe, expect, it } from 'vitest';
import { ulid } from 'ulidx';
import type { Attachment, AttachmentUploadRequest } from '@echo/shared';
import type { Sql } from '../src/durable/sql';
import {
  makeRoom,
  measureUpload,
  readAttachment,
  storeAttachment,
} from '../src/durable/attachments';
import { MessageStore, type NewMessage } from '../src/durable/messageStore';
import { MESSAGES, testSql } from './sqlite';

const NOW = 1_800_000_000_000;

const upload = (text: string, mimeType = 'image/png'): AttachmentUploadRequest => ({
  filename: 'resim.png',
  mimeType,
  sizeBytes: 1,
  totalChunks: 1,
  chunks: [{ index: 0, dataBase64: Buffer.from(text).toString('base64') }],
});

describe('message store', () => {
  let sql: Sql;
  let store: MessageStore;
  let time = NOW;
  const add = (extra: Partial<NewMessage> = {}) =>
    store.add({
      id: ulid((time += 1)),
      channelId: 'c1',
      authorId: 'ada',
      authorName: 'Ada',
      content: 'merhaba',
      attachments: [],
      replyTo: null,
      threadId: null,
      createdAt: time,
      ...extra,
    });
  const contents = () => store.history('c1', undefined, 50).messages.map((m) => m.content);
  const erase = (id: string) => store.erase(store.find(id, 'c1')!);
  const file = (id: string, uploadedBy: string): Attachment => {
    storeAttachment(sql, id, upload('x'), 1, uploadedBy, NOW);
    const url = `/api/groups/g1/attachments/${id}`;
    return { id, name: 'resim.png', size: 1, mimeType: 'image/png', url, type: 'image' };
  };
  const fileCount = () => [...sql.exec(`SELECT id FROM attachments`)].length;

  beforeEach(() => {
    time = NOW;
    sql = testSql(MESSAGES);
    store = new MessageStore(sql);
    store.prepare();
  });

  it('recognises a message that is sent again', () => {
    const sent = add({ clientId: 'x1' });
    expect(store.findSent('ada', 'c1', 'x1', time + 1000)).toEqual(sent);
    expect(store.findSent('bob', 'c1', 'x1', time + 1000)).toBeNull();
    expect(store.findSent('ada', 'c1', 'x1', time + 60 * 60_000)).toBeNull();
  });

  it('quotes readable text only, and nothing that was deleted', () => {
    const plain = add({ content: 'a'.repeat(200) });
    expect(add({ replyTo: plain.id }).replyToContent).toBe('a'.repeat(100));
    const old = add({ content: 'e2ee:v1:abc:def' });
    expect(add({ replyTo: old.id })).toMatchObject({
      replyToAuthorName: 'Ada',
      replyToContent: null,
    });
    erase(plain.id);
    expect(add({ replyTo: plain.id }).replyToContent).toBeNull();
  });

  it('erases a message together with its quotes, reactions and file', () => {
    const target = add({ content: 'gizli', attachments: [file('F1', 'ada')] });
    add({ replyTo: target.id, content: 'cevap' });
    [...sql.exec(`INSERT INTO reactions VALUES (?, 'bob', '👍')`, target.id)];
    erase(target.id);

    expect(contents()).toEqual(['cevap']);
    const everything = JSON.stringify([
      [...sql.exec(`SELECT * FROM messages`)],
      [...sql.exec(`SELECT * FROM reactions`)],
    ]);
    expect(everything).not.toContain('gizli');
    expect(everything).not.toContain('👍');
    expect(fileCount()).toBe(0);
  });

  it('keeps a file that somebody else uploaded or that is still shown', () => {
    const picture = file('F1', 'ada');
    const original = add({ attachments: [picture] });
    const copy = add({ authorId: 'mallory', attachments: [picture] });
    erase(copy.id);
    expect(fileCount()).toBe(1);

    const second = add({ attachments: [picture] });
    erase(original.id);
    expect(fileCount()).toBe(1);
    erase(second.id);
    expect(fileCount()).toBe(0);
  });

  it('counts the answers of a thread in both directions', () => {
    const root = add();
    add({ threadId: root.id });
    expect(store.countReply(root.id, 1, NOW)).toBe(1);
    expect(store.countReply(root.id, 1, NOW)).toBe(2);
    expect(store.countReply(root.id, -1)).toBe(1);
    expect(store.countReply(root.id, -1)).toBe(0);
    expect(store.countReply(root.id, -1)).toBe(0);
    expect(contents()).toHaveLength(1);
    expect(store.thread('c1', root.id, undefined, 10).messages).toHaveLength(1);
  });

  it('pages through the history with its reactions', () => {
    const all = ['a', 'b', 'c'].map((content) => add({ content }));
    [...sql.exec(`INSERT INTO reactions VALUES (?, 'bob', '👍')`, all[0]!.id)];
    const last = store.history('c1', undefined, 2);
    expect(last).toMatchObject({ hasMore: true });
    const first = store.history('c1', last.messages[0]!.id, 2);
    expect(first.messages.map((m) => m.content)).toEqual(['a']);
    expect(first.messages[0]?.reactions).toEqual({ '👍': ['bob'] });
    expect(first.hasMore).toBe(false);
  });
});

describe('attachments', () => {
  it('are measured by their data, not by what the client says', () => {
    expect(measureUpload(upload('merhaba'))).toBe(7);
    expect(measureUpload({ ...upload('merhaba'), totalChunks: 2 })).toBeNull();
    const [chunk] = upload('x').chunks;
    expect(measureUpload({ ...upload('x'), chunks: [{ ...chunk!, index: 3 }] })).toBeNull();
    const twice = { ...upload('x'), totalChunks: 2, chunks: [chunk!, chunk!] };
    expect(measureUpload(twice)).toBeNull();
    const big = { index: 0, dataBase64: 'A'.repeat(14 * 1024 * 1024) };
    expect(measureUpload({ ...upload('x'), chunks: [big] })).toBeNull();
  });

  it('make room by removing the oldest', () => {
    const sql = testSql(MESSAGES);
    for (const [i, id] of ['A', 'B', 'C'].entries()) {
      storeAttachment(sql, id, upload('x'), 40, 'ada', NOW + i);
    }
    makeRoom(sql, 10, 130);
    expect([...sql.exec(`SELECT id FROM attachments`)]).toHaveLength(3);
    makeRoom(sql, 60, 130);
    expect([...sql.exec(`SELECT id FROM attachments`)].map((r) => r.id)).toEqual(['C']);
    expect([...sql.exec(`SELECT * FROM attachment_chunks`)]).toHaveLength(1);
  });

  it('are shown as pictures only when they are pictures', async () => {
    const sql = testSql(MESSAGES);
    storeAttachment(sql, 'P', upload('png'), 3, 'ada', NOW);
    storeAttachment(sql, 'H', upload('<script>', 'text/html'), 8, 'ada', NOW);
    const picture = readAttachment(sql, 'P');
    expect(picture.headers.get('Content-Type')).toBe('image/png');
    expect(await picture.text()).toBe('png');
    const page = readAttachment(sql, 'H');
    expect(page.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(page.headers.get('Content-Disposition')).toMatch(/^attachment/);
    expect(readAttachment(sql, 'missing').status).toBe(404);
  });
});

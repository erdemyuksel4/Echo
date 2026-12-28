import { Buffer } from 'node:buffer';
import { AttachmentSchema, type Attachment, type AttachmentUploadRequest } from '@echo/shared';
import { firstRow, type Sql } from './sql';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_GROUP_BYTES = 1.5 * 1024 * 1024 * 1024;

/** Only pictures are shown by the browser; anything else could be a page that runs scripts. */
const SHOWN_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

/** Size of the data itself; the size the client states can be anything. Null when it is damaged. */
export function measureUpload(upload: AttachmentUploadRequest): number | null {
  const { chunks, totalChunks } = upload;
  const indexes = new Set(chunks.map((c) => c.index));
  if (chunks.length !== totalChunks || indexes.size !== totalChunks) return null;
  let bytes = 0;
  for (const { index, dataBase64 } of chunks) {
    if (index >= totalChunks || dataBase64.length % 4 !== 0) return null;
    const padding = dataBase64.endsWith('==') ? 2 : dataBase64.endsWith('=') ? 1 : 0;
    bytes += (dataBase64.length / 4) * 3 - padding;
  }
  return bytes > 0 && bytes <= MAX_FILE_BYTES ? bytes : null;
}

export function removeAttachment(sql: Sql, id: string): void {
  sql.exec(`DELETE FROM attachment_chunks WHERE attachment_id = ?`, id);
  sql.exec(`DELETE FROM attachments WHERE id = ?`, id);
}

/** The oldest files make room for a new one. */
export function makeRoom(sql: Sql, bytes: number, limit = MAX_GROUP_BYTES): void {
  const total = Number(
    firstRow(sql.exec(`SELECT SUM(size_bytes) AS total FROM attachments`))?.total ?? 0,
  );
  let excess = total + bytes - limit;
  if (excess <= 0) return;
  const oldest = [...sql.exec(`SELECT id, size_bytes FROM attachments ORDER BY created_at ASC`)];
  for (const row of oldest) {
    removeAttachment(sql, String(row.id));
    excess -= Number(row.size_bytes);
    if (excess <= 0) return;
  }
}

export function storeAttachment(
  sql: Sql,
  id: string,
  upload: AttachmentUploadRequest,
  bytes: number,
  uploadedBy: string,
  now: number,
): void {
  sql.exec(
    `INSERT INTO attachments (id, file_name, mime_type, size_bytes, total_chunks, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    upload.filename,
    upload.mimeType,
    bytes,
    upload.totalChunks,
    uploadedBy,
    now,
  );
  for (const chunk of upload.chunks) {
    sql.exec(
      `INSERT INTO attachment_chunks (attachment_id, chunk_index, data_base64) VALUES (?, ?, ?)`,
      id,
      chunk.index,
      chunk.dataBase64,
    );
  }
}

export function readAttachment(sql: Sql, id: string): Response {
  const file = firstRow(sql.exec(`SELECT * FROM attachments WHERE id = ?`, id));
  if (!file) return new Response('Attachment not found', { status: 404 });

  const chunks = [
    ...sql.exec(
      `SELECT data_base64 FROM attachment_chunks WHERE attachment_id = ? ORDER BY chunk_index ASC`,
      id,
    ),
  ];
  if (chunks.length < Number(file.total_chunks)) {
    return new Response('Attachment incomplete', { status: 425 });
  }

  const type = String(file.mime_type).toLowerCase();
  const isShown = SHOWN_TYPES.has(type);
  const body = Buffer.concat(chunks.map((c) => Buffer.from(String(c.data_base64), 'base64')));
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': isShown ? type : 'application/octet-stream',
      'Content-Disposition': `${isShown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(String(file.file_name))}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}

export function parseAttachments(json: unknown): Attachment[] {
  if (typeof json !== 'string' || !json) return [];
  try {
    const parsed = AttachmentSchema.array().safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** The files of this group that a message shows. */
export function storedAttachmentIds(attachments: Attachment[]): string[] {
  return attachments.flatMap(({ url }) => {
    const match = /\/api\/groups\/[^/]+\/attachments\/([0-9A-Za-z]+)$/.exec(url);
    return match?.[1] ? [match[1]] : [];
  });
}

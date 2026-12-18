import type { Request } from 'express';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../db/pool.js';
import { AppError } from '../http/errors.js';
import { removeUploadFile, writeUploadFile } from '../http/upload.js';
import { randomToken } from '../utils/crypto.js';
import { detectFileType } from '../utils/files.js';

export interface ChatAttachmentDto {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'IMAGE' | 'VIDEO';
  url: string;
}

export interface ChatMessageDto {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
  attachments: ChatAttachmentDto[];
}

interface MessageRow {
  id: number;
  conversation_id: number;
  sender_id: number;
  body: string | null;
  read_at: string | null;
  created_at: string;
  sender_name: string;
  sender_role: string;
}

interface AttachmentRow {
  id: number;
  message_id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  kind: 'IMAGE' | 'VIDEO';
}

function mapAttachment(row: AttachmentRow): ChatAttachmentDto {
  return {
    id: Number(row.id),
    originalName: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    kind: row.kind,
    url: `/api/attachments/${row.id}`,
  };
}

function mapMessage(row: MessageRow, attachments: ChatAttachmentDto[]): ChatMessageDto {
  return {
    id: Number(row.id),
    conversationId: Number(row.conversation_id),
    senderId: Number(row.sender_id),
    senderName: row.sender_name,
    senderRole: row.sender_role,
    body: row.body,
    createdAt: row.created_at,
    readAt: row.read_at,
    attachments,
  };
}

function sanitizeOriginalName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  return (cleaned || 'file').slice(0, 255);
}

async function loadAttachments(messageIds: number[]): Promise<Map<number, ChatAttachmentDto[]>> {
  const result = new Map<number, ChatAttachmentDto[]>();
  if (messageIds.length === 0) return result;
  const placeholders = messageIds.map(() => '?').join(',');
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, message_id, original_name, mime_type, size_bytes, kind
       FROM chat_attachments WHERE message_id IN (${placeholders}) ORDER BY id ASC`,
    messageIds,
  );
  for (const raw of rows as unknown as AttachmentRow[]) {
    const list = result.get(Number(raw.message_id)) ?? [];
    list.push(mapAttachment(raw));
    result.set(Number(raw.message_id), list);
  }
  return result;
}

const MESSAGE_SELECT = `
  SELECT m.id, m.conversation_id, m.sender_id, m.body, m.read_at, m.created_at,
         COALESCE(p.display_name, u.username) AS sender_name, u.role AS sender_role
    FROM chat_messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN user_profiles p ON p.user_id = m.sender_id
`;

export async function getMessageById(id: number): Promise<ChatMessageDto> {
  const [rows] = await pool.query<RowDataPacket[]>(`${MESSAGE_SELECT} WHERE m.id = ?`, [id]);
  const row = rows[0] as unknown as MessageRow | undefined;
  if (!row) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
  const attachments = await loadAttachments([Number(row.id)]);
  return mapMessage(row, attachments.get(Number(row.id)) ?? []);
}

export async function listChatMessages(
  conversationId: number,
  options: { afterId?: number; limit?: number } = {},
): Promise<ChatMessageDto[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  let rows: MessageRow[];
  if (options.afterId && options.afterId > 0) {
    const [result] = await pool.query<RowDataPacket[]>(
      `${MESSAGE_SELECT} WHERE m.conversation_id = ? AND m.id > ? ORDER BY m.id ASC LIMIT ?`,
      [conversationId, options.afterId, limit],
    );
    rows = result as unknown as MessageRow[];
  } else {
    const [result] = await pool.query<RowDataPacket[]>(
      `${MESSAGE_SELECT} WHERE m.conversation_id = ? ORDER BY m.id DESC LIMIT ?`,
      [conversationId, limit],
    );
    rows = (result as unknown as MessageRow[]).reverse();
  }
  const attachments = await loadAttachments(rows.map((row) => Number(row.id)));
  return rows.map((row) => mapMessage(row, attachments.get(Number(row.id)) ?? []));
}

export async function getOrCreateConversation(db: PoolConnection | typeof pool, userId: number): Promise<number> {
  const [result] = await db.query<ResultSetHeader>(
    `INSERT INTO chat_conversations (user_id) VALUES (?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [userId],
  );
  return result.insertId;
}

/** Marks every message written by the other party in this conversation as read. */
export async function markConversationRead(conversationId: number, readerId: number): Promise<void> {
  await pool.query(
    'UPDATE chat_messages SET read_at = UTC_TIMESTAMP() WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL',
    [conversationId, readerId],
  );
}

export interface CreateChatMessageInput {
  req: Request;
  conversationId: number;
  senderId: number;
  body: unknown;
  files: Express.Multer.File[] | undefined;
}

export async function createChatMessage(input: CreateChatMessageInput): Promise<ChatMessageDto> {
  const rawBody = input.body;
  if (rawBody !== undefined && rawBody !== null && typeof rawBody !== 'string') {
    throw new AppError(422, 'VALIDATION_ERROR', 'Message text must be a string');
  }
  const body = typeof rawBody === 'string' ? rawBody.trim() : '';
  if (body.length > 4000) {
    throw new AppError(422, 'MESSAGE_TOO_LONG', 'Message is too long');
  }

  const files = input.files ?? [];
  const validated = files.map((file) => {
    const detected = detectFileType(file.buffer);
    if (!detected) {
      throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'Unsupported file type');
    }
    if (file.size > detected.maxBytes) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'File is too large');
    }
    return { file, detected };
  });

  if (!body && validated.length === 0) {
    throw new AppError(422, 'EMPTY_MESSAGE', 'Message cannot be empty');
  }

  const writtenPaths: string[] = [];
  try {
    const stored: Array<{ relativePath: string; originalName: string; mime: string; kind: 'IMAGE' | 'VIDEO'; size: number }> = [];
    for (const { file, detected } of validated) {
      const relativePath = `chat/${input.conversationId}/${randomToken(18)}.${detected.ext}`;
      await writeUploadFile(relativePath, file.buffer);
      writtenPaths.push(relativePath);
      stored.push({
        relativePath,
        originalName: sanitizeOriginalName(file.originalname),
        mime: detected.mime,
        kind: detected.kind,
        size: file.size,
      });
    }

    const messageId = await withTransaction(async (conn) => {
      const [result] = await conn.query<ResultSetHeader>(
        'INSERT INTO chat_messages (conversation_id, sender_id, body) VALUES (?, ?, ?)',
        [input.conversationId, input.senderId, body || null],
      );
      const id = result.insertId;
      for (const item of stored) {
        await conn.query(
          `INSERT INTO chat_attachments
             (conversation_id, message_id, uploader_id, original_name, stored_path, mime_type, size_bytes, kind)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [input.conversationId, id, input.senderId, item.originalName, item.relativePath, item.mime, item.size, item.kind],
        );
      }
      await conn.query('UPDATE chat_conversations SET updated_at = UTC_TIMESTAMP() WHERE id = ?', [input.conversationId]);
      return id;
    });

    return await getMessageById(messageId);
  } catch (error) {
    for (const relativePath of writtenPaths) {
      await removeUploadFile(relativePath);
    }
    throw error;
  }
}

import fs from 'node:fs/promises';
import { Router, type Request } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { chatUpload, resolveUploadPath } from '../http/upload.js';
import { requireAuth } from '../middleware/session.js';
import {
  createChatMessage,
  getOrCreateConversation,
  listChatMessages,
  markConversationRead,
} from '../services/chat.js';
import { parseId } from '../utils/validate.js';

export const chatRouter = Router();
export const attachmentsRouter = Router();

chatRouter.use(requireAuth());

const messagesQuerySchema = z.object({
  afterId: z.coerce.number().int().min(0).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

chatRouter.get(
  '/messages',
  asyncRoute(async (req, res) => {
    const auth = req.auth!;
    const query = messagesQuerySchema.parse(req.query);
    const conversationId = await getOrCreateConversation(pool, auth.userId);
    await markConversationRead(conversationId, auth.userId);
    const messages = await listChatMessages(conversationId, { afterId: query.afterId || undefined, limit: query.limit });
    res.json({ data: { conversationId, messages } });
  }),
);

chatRouter.post(
  '/messages',
  chatUpload.array('files', 4),
  asyncRoute(async (req, res) => {
    const auth = req.auth!;
    const conversationId = await getOrCreateConversation(pool, auth.userId);
    const message = await createChatMessage({
      req,
      conversationId,
      senderId: auth.userId,
      body: req.body?.body,
      files: req.files as Express.Multer.File[] | undefined,
    });
    res.status(201).json({ data: message });
  }),
);

attachmentsRouter.use(requireAuth());

function contentDisposition(name: string): string {
  const fallback = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

attachmentsRouter.get(
  '/:id',
  asyncRoute(async (req: Request, res) => {
    const id = parseId(req.params.id);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT a.id, a.stored_path, a.mime_type, a.original_name, a.kind, c.user_id AS conversation_owner_id
         FROM chat_attachments a
         JOIN chat_conversations c ON c.id = a.conversation_id
        WHERE a.id = ?`,
      [id],
    );
    const attachment = rows[0];
    if (!attachment) throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');

    const auth = req.auth!;
    if (auth.role === 'USER' && Number(attachment.conversation_owner_id) !== auth.userId) {
      // Do not reveal that the attachment exists.
      throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
    }

    const fullPath = resolveUploadPath(String(attachment.stored_path));
    try {
      await fs.access(fullPath);
    } catch {
      throw new AppError(404, 'ATTACHMENT_NOT_FOUND', 'Attachment not found');
    }

    res.setHeader('Content-Type', String(attachment.mime_type));
    res.setHeader('Content-Disposition', contentDisposition(String(attachment.original_name)));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.sendFile(fullPath);
  }),
);

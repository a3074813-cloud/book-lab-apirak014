import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { chatUpload } from '../http/upload.js';
import { requireRole } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import {
  createChatMessage,
  getOrCreateConversation,
  listChatMessages,
  markConversationRead,
} from '../services/chat.js';
import { TRANSACTION_SELECT, mapTransaction, type TransactionRow } from '../services/transactions.js';
import { calculateLateFee, libraryToday } from '../utils/dates.js';
import { escapeLike, likePattern } from '../utils/sql.js';
import { dateOnlySchema, parseId } from '../utils/validate.js';

export const staffRouter = Router();
staffRouter.use(requireRole('STAFF', 'ADMIN'));

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
staffRouter.get(
  '/dashboard',
  asyncRoute(async (_req, res) => {
    const today = libraryToday();
    const [copyRows, titleRows, memberRows, statusRows, overdueRows, activityRows, topRows] = await Promise.all([
      pool.query<RowDataPacket[]>(
        `SELECT cp.status, COUNT(*) AS count
           FROM book_copies cp JOIN books b ON b.id = cp.book_id AND b.status = 'ACTIVE'
          WHERE cp.status <> 'INACTIVE'
          GROUP BY cp.status`,
      ),
      pool.query<RowDataPacket[]>("SELECT COUNT(*) AS count FROM books WHERE status = 'ACTIVE'"),
      pool.query<RowDataPacket[]>("SELECT COUNT(*) AS count FROM users WHERE role = 'USER' AND status = 'ACTIVE'"),
      pool.query<RowDataPacket[]>(
        `SELECT status, COUNT(*) AS count FROM borrow_transactions
          WHERE status IN ('PENDING','RETURN_PENDING','BORROWED') GROUP BY status`,
      ),
      pool.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS count FROM borrow_transactions WHERE status = 'BORROWED' AND due_date < ?",
        [today],
      ),
      pool.query<RowDataPacket[]>(
        `SELECT a.id, a.action, a.created_at, a.previous_state, a.new_state, a.resource_type, a.resource_id,
                COALESCE(p.display_name, u.username) AS actor_name
           FROM audit_logs a
           LEFT JOIN users u ON u.id = a.actor_id
           LEFT JOIN user_profiles p ON p.user_id = a.actor_id
          ORDER BY a.id DESC LIMIT 12`,
      ),
      pool.query<RowDataPacket[]>(
        `SELECT t.user_id, u.username, COALESCE(p.display_name, u.username) AS display_name,
                COUNT(*) AS borrow_count, MAX(t.requested_at) AS last_borrowed_at
           FROM borrow_transactions t
           JOIN users u ON u.id = t.user_id
           LEFT JOIN user_profiles p ON p.user_id = t.user_id
          WHERE t.status IN ('BORROWED','RETURN_PENDING','RETURNED')
          GROUP BY t.user_id, u.username, p.display_name
          ORDER BY borrow_count DESC, last_borrowed_at DESC, t.user_id ASC
          LIMIT 5`,
      ),
    ]);

    let availableCopies = 0;
    let reservedCopies = 0;
    let borrowedCopies = 0;
    for (const row of copyRows[0]) {
      const count = Number(row.count);
      if (row.status === 'AVAILABLE') availableCopies = count;
      else if (row.status === 'RESERVED') reservedCopies = count;
      else if (row.status === 'BORROWED') borrowedCopies = count;
    }
    const statusCounts: Record<string, number> = { PENDING: 0, RETURN_PENDING: 0, BORROWED: 0 };
    for (const row of statusRows[0]) statusCounts[String(row.status)] = Number(row.count);

    res.json({
      data: {
        stats: {
          titles: Number(titleRows[0][0]?.count ?? 0),
          totalCopies: availableCopies + reservedCopies + borrowedCopies,
          availableCopies,
          reservedCopies,
          borrowedCopies,
          members: Number(memberRows[0][0]?.count ?? 0),
          pendingBorrowRequests: statusCounts.PENDING,
          pendingReturns: statusCounts.RETURN_PENDING ?? 0,
          activeBorrows: statusCounts.BORROWED ?? 0,
          overdueBorrows: Number(overdueRows[0][0]?.count ?? 0),
        },
        topBorrowers: topRows[0].map((row) => ({
          userId: Number(row.user_id),
          username: String(row.username),
          displayName: String(row.display_name),
          borrowCount: Number(row.borrow_count),
        })),
        recentActivity: activityRows[0].map((row) => ({
          id: Number(row.id),
          action: String(row.action),
          actorName: (row.actor_name as string | null) ?? null,
          resourceType: (row.resource_type as string | null) ?? null,
          resourceId: row.resource_id === null ? null : String(row.resource_id),
          previousState: (row.previous_state as string | null) ?? null,
          newState: (row.new_state as string | null) ?? null,
          createdAt: String(row.created_at),
        })),
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Operators (for history filter)
// ---------------------------------------------------------------------------
staffRouter.get(
  '/operators',
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.username, u.role, COALESCE(p.display_name, u.username) AS display_name
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.role IN ('STAFF','ADMIN') AND u.status = 'ACTIVE'
        ORDER BY display_name ASC, u.username ASC`,
    );
    res.json({
      data: rows.map((row) => ({
        id: Number(row.id),
        username: String(row.username),
        role: String(row.role),
        displayName: String(row.display_name),
      })),
    });
  }),
);

// ---------------------------------------------------------------------------
// Transaction history / queue
// ---------------------------------------------------------------------------
const toUtc = (date: Date): string => date.toISOString().slice(0, 19).replace('T', ' ');

/** Convert a Bangkok calendar date to the UTC DATETIME of its 00:00 local start. */
function bangkokDayStartUtc(date: string): string {
  return toUtc(new Date(`${date}T00:00:00+07:00`));
}

function bangkokDayEndExclusiveUtc(date: string): string {
  const start = new Date(`${date}T00:00:00+07:00`);
  start.setUTCDate(start.getUTCDate() + 1);
  return toUtc(start);
}

const transactionQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'BORROWED', 'RETURN_PENDING', 'RETURNED', 'REJECTED']).optional(),
  // scope=completed limits the list to finished transactions (used by the history page).
  scope: z.enum(['all', 'open', 'completed']).optional().default('all'),
  search: z.string().trim().max(50).optional().default(''),
  dateFrom: dateOnlySchema.optional(),
  dateTo: dateOnlySchema.optional(),
  operatorId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

async function loadStaffTransaction(id: number) {
  const [rows] = await pool.query<RowDataPacket[]>(`${TRANSACTION_SELECT} WHERE t.id = ?`, [id]);
  const row = rows[0] as unknown as TransactionRow | undefined;
  if (!row) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
  return mapTransaction(row);
}

staffRouter.get(
  '/transactions',
  asyncRoute(async (req, res) => {
    const query = transactionQuerySchema.parse(req.query);
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (query.status) {
      where.push('t.status = ?');
      params.push(query.status);
    }
    if (query.scope === 'completed') {
      where.push("t.status IN ('RETURNED','REJECTED')");
    } else if (query.scope === 'open') {
      where.push("t.status IN ('PENDING','APPROVED','BORROWED','RETURN_PENDING')");
    }
    if (query.search) {
      where.push("t.transaction_code LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLike(query.search)}%`);
    }
    if (query.dateFrom) {
      where.push('t.requested_at >= ?');
      params.push(bangkokDayStartUtc(query.dateFrom));
    }
    if (query.dateTo) {
      where.push('t.requested_at < ?');
      params.push(bangkokDayEndExclusiveUtc(query.dateTo));
    }
    if (query.operatorId) {
      where.push(
        `(? IN (COALESCE(t.approved_by, 0), COALESCE(t.handed_over_by, 0), COALESCE(t.rejected_by, 0))
          OR EXISTS (SELECT 1 FROM return_requests rr WHERE rr.transaction_id = t.id AND rr.confirmed_by = ?))`,
      );
      params.push(query.operatorId, query.operatorId);
    }

    const whereSql = where.join(' AND ');
    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM borrow_transactions t WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;
    const [rows] = await pool.query<RowDataPacket[]>(
      `${TRANSACTION_SELECT} WHERE ${whereSql} ORDER BY t.requested_at DESC, t.id DESC LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    res.json({
      data: {
        items: (rows as unknown as TransactionRow[]).map(mapTransaction),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

staffRouter.get(
  '/transactions/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    res.json({ data: await loadStaffTransaction(id) });
  }),
);

// ---------------------------------------------------------------------------
// Transaction actions (state machine)
// ---------------------------------------------------------------------------
interface LockedTxn extends RowDataPacket {
  id: number;
  transaction_code: string | null;
  book_id: number;
  copy_id: number | null;
  status: string;
  due_date: string;
}

staffRouter.post(
  '/transactions/:id/approve',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [txnRows] = await conn.query<LockedTxn[]>(
        'SELECT id, transaction_code, book_id, copy_id, status, due_date FROM borrow_transactions WHERE id = ? FOR UPDATE',
        [id],
      );
      const txn = txnRows[0];
      if (!txn) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
      if (txn.status !== 'PENDING') {
        throw new AppError(409, 'INVALID_STATE', `Cannot approve a transaction in state ${txn.status}`);
      }

      const [copyRows] = await conn.query<RowDataPacket[]>(
        "SELECT id, copy_code FROM book_copies WHERE book_id = ? AND status = 'AVAILABLE' ORDER BY id ASC LIMIT 1 FOR UPDATE",
        [txn.book_id],
      );
      const copy = copyRows[0];
      if (!copy) throw new AppError(409, 'BOOK_UNAVAILABLE', 'No physical copy is available');

      await conn.query("UPDATE book_copies SET status = 'RESERVED' WHERE id = ?", [copy.id]);
      await conn.query(
        "UPDATE borrow_transactions SET status = 'APPROVED', approved_at = UTC_TIMESTAMP(), approved_by = ?, copy_id = ? WHERE id = ?",
        [actor.userId, copy.id, id],
      );
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BORROW_APPROVED',
        resourceType: 'borrow_transaction',
        resourceId: id,
        previousState: 'PENDING',
        newState: 'APPROVED',
        metadata: { transactionCode: txn.transaction_code, copyId: Number(copy.id), copyCode: copy.copy_code },
        req,
      });
    });

    res.json({ data: await loadStaffTransaction(id) });
  }),
);

staffRouter.post(
  '/transactions/:id/reject',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;
    const input = z.object({ reason: z.string().trim().min(1).max(500) }).parse(req.body);

    await withTransaction(async (conn) => {
      const [txnRows] = await conn.query<LockedTxn[]>(
        'SELECT id, transaction_code, status FROM borrow_transactions WHERE id = ? FOR UPDATE',
        [id],
      );
      const txn = txnRows[0];
      if (!txn) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
      if (txn.status !== 'PENDING') {
        throw new AppError(409, 'INVALID_STATE', `Cannot reject a transaction in state ${txn.status}`);
      }
      await conn.query(
        "UPDATE borrow_transactions SET status = 'REJECTED', rejected_at = UTC_TIMESTAMP(), rejected_by = ?, rejection_reason = ? WHERE id = ?",
        [actor.userId, input.reason, id],
      );
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BORROW_REJECTED',
        resourceType: 'borrow_transaction',
        resourceId: id,
        previousState: 'PENDING',
        newState: 'REJECTED',
        metadata: { transactionCode: txn.transaction_code, reason: input.reason },
        req,
      });
    });

    res.json({ data: await loadStaffTransaction(id) });
  }),
);

staffRouter.post(
  '/transactions/:id/confirm-borrow',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [txnRows] = await conn.query<LockedTxn[]>(
        'SELECT id, transaction_code, book_id, copy_id, status FROM borrow_transactions WHERE id = ? FOR UPDATE',
        [id],
      );
      const txn = txnRows[0];
      if (!txn) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
      if (txn.status !== 'APPROVED') {
        throw new AppError(409, 'INVALID_STATE', `Cannot hand over a transaction in state ${txn.status}`);
      }
      if (!txn.copy_id) throw new AppError(409, 'COPY_NOT_ASSIGNED', 'No copy is reserved for this transaction');

      const [copyRows] = await conn.query<RowDataPacket[]>(
        'SELECT id, status, copy_code FROM book_copies WHERE id = ? FOR UPDATE',
        [txn.copy_id],
      );
      const copy = copyRows[0];
      if (!copy || copy.status !== 'RESERVED') {
        throw new AppError(409, 'COPY_NOT_RESERVED', 'Reserved copy is not available for handover');
      }

      await conn.query("UPDATE book_copies SET status = 'BORROWED' WHERE id = ?", [copy.id]);
      await conn.query(
        "UPDATE borrow_transactions SET status = 'BORROWED', handed_over_at = UTC_TIMESTAMP(), handed_over_by = ? WHERE id = ?",
        [actor.userId, id],
      );
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BORROW_HANDED_OVER',
        resourceType: 'borrow_transaction',
        resourceId: id,
        previousState: 'APPROVED',
        newState: 'BORROWED',
        metadata: { transactionCode: txn.transaction_code, copyId: Number(copy.id), copyCode: copy.copy_code },
        req,
      });
    });

    res.json({ data: await loadStaffTransaction(id) });
  }),
);

staffRouter.post(
  '/transactions/:id/confirm-return',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;
    const returnDate = libraryToday();

    await withTransaction(async (conn) => {
      const [txnRows] = await conn.query<LockedTxn[]>(
        'SELECT id, transaction_code, book_id, copy_id, status, due_date FROM borrow_transactions WHERE id = ? FOR UPDATE',
        [id],
      );
      const txn = txnRows[0];
      if (!txn) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
      if (txn.status !== 'RETURN_PENDING') {
        throw new AppError(409, 'INVALID_STATE', `Cannot confirm return in state ${txn.status}`);
      }

      const [rrRows] = await conn.query<RowDataPacket[]>(
        'SELECT id FROM return_requests WHERE transaction_id = ? FOR UPDATE',
        [id],
      );
      const returnRequest = rrRows[0];
      if (!returnRequest) {
        throw new AppError(409, 'RETURN_REQUEST_MISSING', 'No return request exists for this transaction');
      }

      const fee = calculateLateFee(txn.due_date, returnDate);

      if (txn.copy_id) {
        await conn.query("UPDATE book_copies SET status = 'AVAILABLE' WHERE id = ? AND status = 'BORROWED'", [txn.copy_id]);
      }
      await conn.query(
        `UPDATE return_requests
            SET confirmed_at = UTC_TIMESTAMP(), confirmed_by = ?, late_days = ?, late_fee = ?
          WHERE id = ?`,
        [actor.userId, fee.lateDays, fee.lateFee, returnRequest.id],
      );
      await conn.query(
        `UPDATE borrow_transactions
            SET status = 'RETURNED', returned_at = UTC_TIMESTAMP(), late_days = ?, late_fee = ?
          WHERE id = ?`,
        [fee.lateDays, fee.lateFee, id],
      );
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'RETURN_CONFIRMED',
        resourceType: 'borrow_transaction',
        resourceId: id,
        previousState: 'RETURN_PENDING',
        newState: 'RETURNED',
        metadata: {
          transactionCode: txn.transaction_code,
          dueDate: txn.due_date,
          returnedDate: returnDate,
          lateDays: fee.lateDays,
          lateFee: fee.lateFee,
        },
        req,
      });
    });

    res.json({ data: await loadStaffTransaction(id) });
  }),
);

// ---------------------------------------------------------------------------
// Staff chat
// ---------------------------------------------------------------------------
async function loadTargetUser(userId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.username, u.role, COALESCE(p.display_name, u.username) AS display_name
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`,
    [userId],
  );
  const user = rows[0];
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return { id: Number(user.id), username: String(user.username), role: String(user.role), displayName: String(user.display_name) };
}

staffRouter.get(
  '/conversations',
  asyncRoute(async (req, res) => {
    const search = z.string().trim().max(100).optional().default('').parse(req.query.search);
    const params: unknown[] = [];
    let searchSql = '';
    if (search) {
      const pattern = likePattern(search);
      searchSql = `WHERE (u.username LIKE ? ESCAPE '\\\\' OR COALESCE(p.display_name, u.username) LIKE ? ESCAPE '\\\\')`;
      params.push(pattern, pattern);
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.user_id, c.updated_at, u.username, COALESCE(p.display_name, u.username) AS display_name,
              (SELECT m.body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
              (SELECT COUNT(*) FROM chat_attachments a WHERE a.conversation_id = c.id
                 AND a.message_id = (SELECT MAX(m2.id) FROM chat_messages m2 WHERE m2.conversation_id = c.id)) AS last_attachment_count,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.conversation_id = c.id AND m.sender_id = c.user_id AND m.read_at IS NULL) AS unread_count
         FROM chat_conversations c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN user_profiles p ON p.user_id = c.user_id
         ${searchSql}
        ORDER BY c.updated_at DESC, c.id DESC
        LIMIT 100`,
      params,
    );
    res.json({
      data: rows.map((row) => ({
        conversationId: Number(row.id),
        userId: Number(row.user_id),
        username: String(row.username),
        displayName: String(row.display_name),
        lastMessage: (row.last_message as string | null) ?? null,
        lastAttachmentCount: Number(row.last_attachment_count),
        unreadCount: Number(row.unread_count),
        updatedAt: String(row.updated_at),
      })),
    });
  }),
);

staffRouter.get(
  '/members',
  asyncRoute(async (req, res) => {
    const search = z.string().trim().max(100).optional().default('').parse(req.query.search);
    const params: unknown[] = [];
    let searchSql = '';
    if (search) {
      const pattern = likePattern(search);
      searchSql = `AND (u.username LIKE ? ESCAPE '\\\\' OR COALESCE(p.display_name, u.username) LIKE ? ESCAPE '\\\\')`;
      params.push(pattern, pattern);
    }
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.username, COALESCE(p.display_name, u.username) AS display_name, c.id AS conversation_id
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         LEFT JOIN chat_conversations c ON c.user_id = u.id
        WHERE u.role = 'USER' AND u.status = 'ACTIVE' ${searchSql}
        ORDER BY display_name ASC LIMIT 100`,
      params,
    );
    res.json({
      data: rows.map((row) => ({
        userId: Number(row.id),
        username: String(row.username),
        displayName: String(row.display_name),
        conversationId: row.conversation_id === null ? null : Number(row.conversation_id),
      })),
    });
  }),
);

const chatMessagesQuery = z.object({
  afterId: z.coerce.number().int().min(0).optional().default(0),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

staffRouter.get(
  '/conversations/:userId/messages',
  asyncRoute(async (req, res) => {
    const targetId = parseId(req.params.userId);
    const query = chatMessagesQuery.parse(req.query);
    const target = await loadTargetUser(targetId);
    const conversationId = await getOrCreateConversation(pool, target.id);
    await markConversationRead(conversationId, req.auth!.userId);
    const messages = await listChatMessages(conversationId, { afterId: query.afterId || undefined, limit: query.limit });
    res.json({ data: { conversationId, user: target, messages } });
  }),
);

staffRouter.post(
  '/conversations/:userId/messages',
  chatUpload.array('files', 4),
  asyncRoute(async (req, res) => {
    const targetId = parseId(req.params.userId);
    const target = await loadTargetUser(targetId);
    const conversationId = await getOrCreateConversation(pool, target.id);
    const message = await createChatMessage({
      req,
      conversationId,
      senderId: req.auth!.userId,
      body: req.body?.body,
      files: req.files as Express.Multer.File[] | undefined,
    });
    res.status(201).json({ data: message });
  }),
);

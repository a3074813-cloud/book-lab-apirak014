import { Router } from 'express';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { requireAuth } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import { TRANSACTION_SELECT, mapTransaction, type TransactionRow } from '../services/transactions.js';
import { config } from '../config.js';
import { daysBetween, libraryToday } from '../utils/dates.js';
import { dateOnlySchema, parseId, phoneDigits10Schema, postalCodeSchema } from '../utils/validate.js';

export const transactionsRouter = Router();

transactionsRouter.use(requireAuth());

const borrowSchema = z.object({
  bookId: z.number().int().positive(),
  borrowerFullName: z.string().trim().min(1).max(150),
  borrowerPhone: phoneDigits10Schema,
  borrowDate: dateOnlySchema,
  dueDate: dateOnlySchema,
  subdistrict: z.string().trim().min(1).max(100),
  district: z.string().trim().min(1).max(100),
  province: z.string().trim().min(1).max(100),
  postalCode: postalCodeSchema,
  saveProfile: z.boolean().optional().default(false),
});

const listQuerySchema = z.object({
  scope: z.enum(['all', 'active', 'history']).optional().default('all'),
  status: z.enum(['PENDING', 'APPROVED', 'BORROWED', 'RETURN_PENDING', 'RETURNED', 'REJECTED']).optional(),
  search: z.string().trim().max(50).optional().default(''),
  sort: z.enum(['newest', 'oldest']).optional().default('newest'),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(10),
});

async function loadOwnTransaction(conn: PoolConnection | typeof pool, id: number, userId: number, lock = false) {
  const [rows] = await conn.query<RowDataPacket[]>(
    `${TRANSACTION_SELECT} WHERE t.id = ? AND t.user_id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id, userId],
  );
  const row = rows[0] as unknown as TransactionRow | undefined;
  return row ? mapTransaction(row) : null;
}

transactionsRouter.post(
  '/borrow-requests',
  asyncRoute(async (req, res) => {
    const input = borrowSchema.parse(req.body);
    const userId = req.auth!.userId;
    const today = libraryToday();

    if (input.borrowDate < today) {
      throw new AppError(422, 'BORROW_DATE_IN_PAST', 'Borrow date cannot be in the past');
    }
    const span = daysBetween(input.borrowDate, input.dueDate);
    if (span <= 0) {
      throw new AppError(422, 'DUE_DATE_INVALID', 'Due date must be after the borrow date');
    }
    if (span > config.maxBorrowDays) {
      throw new AppError(422, 'BORROW_PERIOD_TOO_LONG', `Borrowing period cannot exceed ${config.maxBorrowDays} days`);
    }

    const transactionId = await withTransaction(async (conn) => {
      const [books] = await conn.query<RowDataPacket[]>(
        'SELECT id, price, status, title FROM books WHERE id = ? FOR UPDATE',
        [input.bookId],
      );
      const book = books[0];
      if (!book || book.status !== 'ACTIVE') {
        throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
      }

      const [copyRows] = await conn.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS available FROM book_copies WHERE book_id = ? AND status = 'AVAILABLE'",
        [input.bookId],
      );
      if (Number(copyRows[0]?.available ?? 0) <= 0) {
        throw new AppError(409, 'BOOK_UNAVAILABLE', 'No copies are available to borrow');
      }

      const [dupes] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM borrow_transactions
          WHERE user_id = ? AND book_id = ? AND status IN ('PENDING','APPROVED','BORROWED','RETURN_PENDING')
          LIMIT 1`,
        [userId, input.bookId],
      );
      if (dupes[0]) {
        throw new AppError(409, 'DUPLICATE_BORROW', 'You already have an active request for this book');
      }

      const [inserted] = await conn.query<import('mysql2/promise').ResultSetHeader>(
        `INSERT INTO borrow_transactions (user_id, book_id, status, book_price_snapshot, borrow_date, due_date, requested_at)
         VALUES (?, ?, 'PENDING', ?, ?, ?, UTC_TIMESTAMP())`,
        [userId, input.bookId, Number(book.price), input.borrowDate, input.dueDate],
      );
      const newId = inserted.insertId;
      const year = today.slice(0, 4);
      await conn.query(
        "UPDATE borrow_transactions SET transaction_code = CONCAT('BL-', ?, '-', LPAD(id, 6, '0')) WHERE id = ?",
        [year, newId],
      );

      await conn.query(
        `INSERT INTO borrow_requests (transaction_id, borrower_full_name, borrower_phone, subdistrict, district, province, postal_code)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [newId, input.borrowerFullName, input.borrowerPhone, input.subdistrict, input.district, input.province, input.postalCode],
      );

      if (input.saveProfile) {
        await conn.query(
          `UPDATE user_profiles SET full_name = ?, phone = ? WHERE user_id = ?`,
          [input.borrowerFullName, input.borrowerPhone, userId],
        );
        await conn.query(
          `INSERT INTO user_addresses (user_id, subdistrict, district, province, postal_code)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE subdistrict = VALUES(subdistrict), district = VALUES(district),
             province = VALUES(province), postal_code = VALUES(postal_code)`,
          [userId, input.subdistrict, input.district, input.province, input.postalCode],
        );
      }

      const [codeRows] = await conn.query<RowDataPacket[]>(
        'SELECT transaction_code FROM borrow_transactions WHERE id = ?',
        [newId],
      );
      await writeAudit(conn, {
        actorId: userId,
        action: 'BORROW_REQUESTED',
        resourceType: 'borrow_transaction',
        resourceId: newId,
        newState: 'PENDING',
        metadata: { transactionCode: codeRows[0]?.transaction_code ?? null, bookId: input.bookId },
        req,
      });

      return newId;
    });

    const created = await loadOwnTransaction(pool, transactionId, userId);
    res.status(201).json({ data: created });
  }),
);

transactionsRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const where: string[] = ['t.user_id = ?'];
    const params: unknown[] = [req.auth!.userId];

    if (query.scope === 'active') {
      where.push("t.status IN ('PENDING','APPROVED','BORROWED','RETURN_PENDING')");
    } else if (query.scope === 'history') {
      where.push("t.status IN ('RETURNED','REJECTED')");
    }
    if (query.status) {
      where.push('t.status = ?');
      params.push(query.status);
    }
    if (query.search) {
      where.push("t.transaction_code LIKE ? ESCAPE '\\\\'");
      params.push(`%${query.search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`);
    }
    const whereSql = where.join(' AND ');
    const orderSql = query.sort === 'oldest' ? 't.requested_at ASC, t.id ASC' : 't.requested_at DESC, t.id DESC';

    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM borrow_transactions t WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;

    const [rows] = await pool.query<RowDataPacket[]>(
      `${TRANSACTION_SELECT} WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    const items = (rows as unknown as TransactionRow[]).map(mapTransaction);
    res.json({
      data: {
        items,
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

transactionsRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const transaction = await loadOwnTransaction(pool, id, req.auth!.userId);
    if (!transaction) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
    res.json({ data: transaction });
  }),
);

transactionsRouter.post(
  '/:id/return-request',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const userId = req.auth!.userId;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, status, transaction_code FROM borrow_transactions WHERE id = ? AND user_id = ? FOR UPDATE',
        [id, userId],
      );
      const txn = rows[0];
      if (!txn) throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaction not found');
      if (txn.status !== 'BORROWED') {
        throw new AppError(409, 'INVALID_STATE', 'Only borrowed books can be returned');
      }
      const [existing] = await conn.query<RowDataPacket[]>('SELECT id FROM return_requests WHERE transaction_id = ?', [id]);
      if (existing[0]) throw new AppError(409, 'DUPLICATE_RETURN_REQUEST', 'A return request already exists');

      await conn.query(
        'INSERT INTO return_requests (transaction_id, requested_at) VALUES (?, UTC_TIMESTAMP())',
        [id],
      );
      await conn.query("UPDATE borrow_transactions SET status = 'RETURN_PENDING' WHERE id = ?", [id]);
      await writeAudit(conn, {
        actorId: userId,
        action: 'RETURN_REQUESTED',
        resourceType: 'borrow_transaction',
        resourceId: id,
        previousState: 'BORROWED',
        newState: 'RETURN_PENDING',
        metadata: { transactionCode: txn.transaction_code },
        req,
      });
    });

    const updated = await loadOwnTransaction(pool, id, userId);
    res.json({ data: updated });
  }),
);

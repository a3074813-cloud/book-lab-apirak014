import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { requireAuth } from '../middleware/session.js';
import { BOOK_SUMMARY_SELECT, mapBook, type BookRow } from '../services/bookQueries.js';
import { parseId, paginationSchema } from '../utils/validate.js';

export const favoritesRouter = Router();

favoritesRouter.use(requireAuth());

favoritesRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const query = paginationSchema.parse({ page: req.query.page, pageSize: req.query.pageSize });
    const userId = req.auth!.userId;
    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM favorites f JOIN books b ON b.id = f.book_id
        WHERE f.user_id = ? AND b.status = 'ACTIVE'`,
      [userId],
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;
    const [rows] = await pool.query<RowDataPacket[]>(
      `${BOOK_SUMMARY_SELECT}
        JOIN favorites f ON f.book_id = b.id AND f.user_id = ?
        WHERE b.status = 'ACTIVE'
        ORDER BY f.created_at DESC, b.id DESC
        LIMIT ? OFFSET ?`,
      [userId, query.pageSize, offset],
    );
    const items = (rows as unknown as BookRow[]).map((row) => ({ ...mapBook(row), isFavorite: true }));
    res.json({
      data: {
        items,
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

favoritesRouter.post(
  '/',
  asyncRoute(async (req, res) => {
    const input = z.object({ bookId: z.number().int().positive() }).parse(req.body);
    const [books] = await pool.query<RowDataPacket[]>("SELECT id FROM books WHERE id = ? AND status = 'ACTIVE'", [input.bookId]);
    if (!books[0]) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
    await pool.query('INSERT IGNORE INTO favorites (user_id, book_id) VALUES (?, ?)', [req.auth!.userId, input.bookId]);
    res.status(201).json({ data: { bookId: input.bookId, isFavorite: true } });
  }),
);

favoritesRouter.delete(
  '/:bookId',
  asyncRoute(async (req, res) => {
    const bookId = parseId(req.params.bookId);
    await pool.query('DELETE FROM favorites WHERE user_id = ? AND book_id = ?', [req.auth!.userId, bookId]);
    res.status(204).end();
  }),
);

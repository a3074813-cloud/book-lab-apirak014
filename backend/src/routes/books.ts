import fs from 'node:fs/promises';
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { resolveUploadPath } from '../http/upload.js';
import { BOOK_SUMMARY_SELECT, mapBook, type BookRow } from '../services/bookQueries.js';
import { likePattern } from '../utils/sql.js';
import { parseId } from '../utils/validate.js';

export const booksRouter = Router();
export const categoriesRouter = Router();

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  categoryId: z.coerce.number().int().positive().optional(),
  sort: z.enum(['newest', 'title_asc', 'title_desc', 'author_asc']).optional().default('newest'),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(50).optional().default(12),
});

const SORT_CLAUSES: Record<string, string> = {
  newest: 'b.created_at DESC, b.id DESC',
  title_asc: 'b.title ASC, b.id ASC',
  title_desc: 'b.title DESC, b.id DESC',
  author_asc: 'b.author ASC, b.title ASC',
};

categoriesRouter.get(
  '/',
  asyncRoute(async (_req, res) => {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.dewey_code, c.name_th, c.name_en,
              (SELECT COUNT(*) FROM books b WHERE b.category_id = c.id AND b.status = 'ACTIVE') AS book_count
         FROM book_categories c
        ORDER BY c.dewey_code ASC`,
    );
    res.json({
      data: rows.map((row) => ({
        id: Number(row.id),
        deweyCode: row.dewey_code as string,
        nameTh: row.name_th as string,
        nameEn: row.name_en as string,
        bookCount: Number(row.book_count),
      })),
    });
  }),
);

booksRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const where: string[] = ["b.status = 'ACTIVE'"];
    const params: unknown[] = [];

    if (query.search) {
      const pattern = likePattern(query.search);
      where.push("(b.title LIKE ? ESCAPE '\\\\' OR b.author LIKE ? ESCAPE '\\\\' OR b.isbn LIKE ? ESCAPE '\\\\')");
      params.push(pattern, pattern, pattern);
    }
    if (query.categoryId) {
      where.push('b.category_id = ?');
      params.push(query.categoryId);
    }
    const whereSql = where.join(' AND ');
    const orderSql = SORT_CLAUSES[query.sort] ?? SORT_CLAUSES.newest;

    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM books b WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;

    const [rows] = await pool.query<RowDataPacket[]>(
      `${BOOK_SUMMARY_SELECT} WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    const books = (rows as unknown as BookRow[]).map(mapBook);

    const favoriteIds = new Set<number>();
    if (req.auth && books.length > 0) {
      const ids = books.map((book) => book.id);
      const placeholders = ids.map(() => '?').join(',');
      const [favRows] = await pool.query<RowDataPacket[]>(
        `SELECT book_id FROM favorites WHERE user_id = ? AND book_id IN (${placeholders})`,
        [req.auth.userId, ...ids],
      );
      for (const fav of favRows) favoriteIds.add(Number(fav.book_id));
    }

    res.json({
      data: {
        items: books.map((book) => ({ ...book, isFavorite: favoriteIds.has(book.id) })),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

booksRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const [rows] = await pool.query<RowDataPacket[]>(`${BOOK_SUMMARY_SELECT} WHERE b.id = ? AND b.status = 'ACTIVE'`, [id]);
    const row = rows[0] as unknown as BookRow | undefined;
    if (!row) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
    const book = mapBook(row);

    let isFavorite = false;
    if (req.auth) {
      const [fav] = await pool.query<RowDataPacket[]>('SELECT 1 AS ok FROM favorites WHERE user_id = ? AND book_id = ?', [
        req.auth.userId,
        id,
      ]);
      isFavorite = fav.length > 0;
    }
    res.json({ data: { ...book, isFavorite } });
  }),
);

booksRouter.get(
  '/:id/cover',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const [rows] = await pool.query<RowDataPacket[]>('SELECT cover_path FROM books WHERE id = ?', [id]);
    const coverPath = rows[0]?.cover_path as string | null | undefined;
    if (!coverPath) throw new AppError(404, 'COVER_NOT_FOUND', 'No cover image');
    const fullPath = resolveUploadPath(coverPath);
    try {
      await fs.access(fullPath);
    } catch {
      throw new AppError(404, 'COVER_NOT_FOUND', 'No cover image');
    }
    const ext = fullPath.split('.').pop()?.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  }),
);

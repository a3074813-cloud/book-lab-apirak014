import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { imageUpload, removeUploadFile, writeUploadFile } from '../http/upload.js';
import { requireRole } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import { BOOK_SUMMARY_SELECT, mapBook, type BookRow } from '../services/bookQueries.js';
import { randomToken } from '../utils/crypto.js';
import { detectImageType } from '../utils/files.js';
import { likePattern } from '../utils/sql.js';
import { parseId } from '../utils/validate.js';

export const staffBooksRouter = Router();
staffBooksRouter.use(requireRole('STAFF', 'ADMIN'));

const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  categoryId: z.coerce.number().int().positive().optional(),
  status: z.enum(['ALL', 'ACTIVE', 'INACTIVE']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const optionalNullableText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null));

const bookFields = {
  isbn: z
    .string()
    .trim()
    .regex(/^[0-9Xx-]{10,17}$/, 'ISBN must be 10 to 17 characters (digits, X or dash)'),
  title: z.string().trim().min(1).max(255),
  author: z.string().trim().min(1).max(255),
  publisher: optionalNullableText(255),
  publishedYear: z
    .union([z.number().int().min(1000).max(2200), z.null()])
    .optional(),
  categoryId: z.number().int().positive(),
  description: optionalNullableText(5000),
  price: z.number().min(0).max(10_000_000),
};

const createBookSchema = z.object({
  ...bookFields,
  initialCopies: z.number().int().min(0).max(500).optional().default(1),
});

const updateBookSchema = z.object({
  isbn: bookFields.isbn.optional(),
  title: bookFields.title.optional(),
  author: bookFields.author.optional(),
  publisher: bookFields.publisher,
  publishedYear: bookFields.publishedYear,
  categoryId: bookFields.categoryId.optional(),
  description: bookFields.description,
  price: bookFields.price.optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

async function loadBookSummary(id: number) {
  const [rows] = await pool.query<RowDataPacket[]>(`${BOOK_SUMMARY_SELECT} WHERE b.id = ?`, [id]);
  const row = rows[0] as unknown as BookRow | undefined;
  if (!row) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
  return mapBook(row);
}

staffBooksRouter.get(
  '/books',
  asyncRoute(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (query.status !== 'ALL') {
      where.push('b.status = ?');
      params.push(query.status);
    }
    if (query.categoryId) {
      where.push('b.category_id = ?');
      params.push(query.categoryId);
    }
    if (query.search) {
      const pattern = likePattern(query.search);
      where.push("(b.title LIKE ? ESCAPE '\\\\' OR b.author LIKE ? ESCAPE '\\\\' OR b.isbn LIKE ? ESCAPE '\\\\')");
      params.push(pattern, pattern, pattern);
    }
    const whereSql = where.join(' AND ');
    const [countRows] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM books b WHERE ${whereSql}`, params);
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;
    const [rows] = await pool.query<RowDataPacket[]>(
      `${BOOK_SUMMARY_SELECT} WHERE ${whereSql} ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    res.json({
      data: {
        items: (rows as unknown as BookRow[]).map(mapBook),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

staffBooksRouter.post(
  '/books',
  asyncRoute(async (req, res) => {
    const input = createBookSchema.parse(req.body);
    const actor = req.auth!;

    const bookId = await withTransaction(async (conn) => {
      const [category] = await conn.query<RowDataPacket[]>('SELECT id FROM book_categories WHERE id = ?', [input.categoryId]);
      if (!category[0]) throw new AppError(422, 'CATEGORY_NOT_FOUND', 'Category not found');

      const [existing] = await conn.query<RowDataPacket[]>('SELECT id FROM books WHERE isbn = ?', [input.isbn]);
      if (existing[0]) throw new AppError(409, 'ISBN_EXISTS', 'A book with this ISBN already exists');

      const [result] = await conn.query<ResultSetHeader>(
        `INSERT INTO books (isbn, title, author, publisher, published_year, category_id, description, price, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        [
          input.isbn,
          input.title,
          input.author,
          input.publisher ?? null,
          input.publishedYear ?? null,
          input.categoryId,
          input.description ?? null,
          input.price,
          actor.userId,
        ],
      );
      const newId = result.insertId;
      for (let i = 1; i <= input.initialCopies; i += 1) {
        await conn.query('INSERT INTO book_copies (book_id, copy_code) VALUES (?, ?)', [
          newId,
          `CP-${newId}-${String(i).padStart(4, '0')}`,
        ]);
      }
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BOOK_CREATED',
        resourceType: 'book',
        resourceId: newId,
        newState: 'ACTIVE',
        metadata: { isbn: input.isbn, title: input.title, initialCopies: input.initialCopies },
        req,
      });
      return newId;
    });

    res.status(201).json({ data: await loadBookSummary(bookId) });
  }),
);

staffBooksRouter.patch(
  '/books/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const input = updateBookSchema.parse(req.body);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT id, isbn, title, author, price, status FROM books WHERE id = ? FOR UPDATE', [id]);
      const book = rows[0];
      if (!book) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');

      if (input.categoryId !== undefined) {
        const [category] = await conn.query<RowDataPacket[]>('SELECT id FROM book_categories WHERE id = ?', [input.categoryId]);
        if (!category[0]) throw new AppError(422, 'CATEGORY_NOT_FOUND', 'Category not found');
      }
      if (input.isbn !== undefined && input.isbn !== book.isbn) {
        const [dup] = await conn.query<RowDataPacket[]>('SELECT id FROM books WHERE isbn = ? AND id <> ?', [input.isbn, id]);
        if (dup[0]) throw new AppError(409, 'ISBN_EXISTS', 'A book with this ISBN already exists');
      }

      const sets: string[] = [];
      const params: unknown[] = [];
      const columns: Array<[string, unknown]> = [
        ['isbn', input.isbn],
        ['title', input.title],
        ['author', input.author],
        ['publisher', input.publisher],
        ['published_year', input.publishedYear],
        ['category_id', input.categoryId],
        ['description', input.description],
        ['price', input.price],
        ['status', input.status],
      ];
      const changed: string[] = [];
      for (const [column, value] of columns) {
        if (value !== undefined) {
          sets.push(`${column} = ?`);
          params.push(value);
          changed.push(column);
        }
      }
      if (sets.length === 0) {
        throw new AppError(422, 'NO_CHANGES', 'No fields to update');
      }
      await conn.query(`UPDATE books SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BOOK_UPDATED',
        resourceType: 'book',
        resourceId: id,
        previousState: input.status ? String(book.status) : null,
        newState: input.status ?? null,
        metadata: { changedFields: changed },
        req,
      });
    });

    res.json({ data: await loadBookSummary(id) });
  }),
);

staffBooksRouter.get(
  '/books/:id/copies',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const [bookRows] = await pool.query<RowDataPacket[]>('SELECT id FROM books WHERE id = ?', [id]);
    if (!bookRows[0]) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.copy_code, c.status, c.created_at,
              (SELECT t.transaction_code FROM borrow_transactions t
                WHERE t.copy_id = c.id AND t.status IN ('APPROVED','BORROWED','RETURN_PENDING')
                ORDER BY t.id DESC LIMIT 1) AS active_transaction_code
         FROM book_copies c
        WHERE c.book_id = ?
        ORDER BY c.id ASC`,
      [id],
    );
    res.json({
      data: rows.map((row) => ({
        id: Number(row.id),
        copyCode: String(row.copy_code),
        status: String(row.status),
        createdAt: String(row.created_at),
        activeTransactionCode: (row.active_transaction_code as string | null) ?? null,
      })),
    });
  }),
);

staffBooksRouter.post(
  '/books/:id/copies',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const input = z.object({ count: z.number().int().min(1).max(100) }).parse(req.body);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM books WHERE id = ? FOR UPDATE', [id]);
      const book = rows[0];
      if (!book) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
      if (book.status !== 'ACTIVE') throw new AppError(409, 'BOOK_INACTIVE', 'Book is inactive');

      const [countRows] = await conn.query<RowDataPacket[]>('SELECT COUNT(*) AS total FROM book_copies WHERE book_id = ?', [id]);
      const start = Number(countRows[0]?.total ?? 0) + 1;
      for (let i = 0; i < input.count; i += 1) {
        await conn.query('INSERT INTO book_copies (book_id, copy_code) VALUES (?, ?)', [
          id,
          `CP-${id}-${String(start + i).padStart(4, '0')}`,
        ]);
      }
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'COPIES_ADDED',
        resourceType: 'book',
        resourceId: id,
        metadata: { added: input.count, fromSeq: start, toSeq: start + input.count - 1 },
        req,
      });
    });

    res.status(201).json({ data: await loadBookSummary(id) });
  }),
);

staffBooksRouter.delete(
  '/copies/:copyId',
  asyncRoute(async (req, res) => {
    const copyId = parseId(req.params.copyId);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        'SELECT id, book_id, copy_code, status FROM book_copies WHERE id = ? FOR UPDATE',
        [copyId],
      );
      const copy = rows[0];
      if (!copy) throw new AppError(404, 'COPY_NOT_FOUND', 'Copy not found');
      if (copy.status !== 'AVAILABLE') {
        throw new AppError(409, 'COPY_NOT_AVAILABLE', 'Only available copies can be removed');
      }
      await conn.query("UPDATE book_copies SET status = 'INACTIVE' WHERE id = ?", [copyId]);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'COPY_REMOVED',
        resourceType: 'book_copy',
        resourceId: copyId,
        previousState: 'AVAILABLE',
        newState: 'INACTIVE',
        metadata: { bookId: Number(copy.book_id), copyCode: copy.copy_code },
        req,
      });
    });

    res.status(204).end();
  }),
);

staffBooksRouter.delete(
  '/books/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT id, status FROM books WHERE id = ? FOR UPDATE', [id]);
      const book = rows[0];
      if (!book) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');
      if (book.status === 'INACTIVE') throw new AppError(409, 'BOOK_ALREADY_INACTIVE', 'Book is already inactive');

      const [active] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM borrow_transactions
          WHERE book_id = ? AND status IN ('PENDING','APPROVED','BORROWED','RETURN_PENDING') LIMIT 1`,
        [id],
      );
      if (active[0]) throw new AppError(409, 'BOOK_HAS_ACTIVE_TRANSACTIONS', 'Book has active borrow transactions');

      // Copies keep their state so a later reactivation (PATCH status=ACTIVE) restores availability.
      // An inactive book cannot be borrowed because every borrow path requires status = 'ACTIVE'.
      await conn.query("UPDATE books SET status = 'INACTIVE', deleted_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'BOOK_DEACTIVATED',
        resourceType: 'book',
        resourceId: id,
        previousState: 'ACTIVE',
        newState: 'INACTIVE',
        req,
      });
    });

    res.status(204).end();
  }),
);

staffBooksRouter.post(
  '/books/:id/cover',
  imageUpload.single('cover'),
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;
    const file = req.file;
    if (!file) throw new AppError(400, 'FILE_REQUIRED', 'An image file is required');
    const detected = detectImageType(file.buffer);
    if (!detected) throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'Only JPEG, PNG, GIF or WebP images are allowed');
    if (file.size > detected.maxBytes) throw new AppError(413, 'FILE_TOO_LARGE', 'Image is too large');

    const [rows] = await pool.query<RowDataPacket[]>('SELECT id, cover_path FROM books WHERE id = ?', [id]);
    const book = rows[0];
    if (!book) throw new AppError(404, 'BOOK_NOT_FOUND', 'Book not found');

    const relativePath = `covers/${randomToken(18)}.${detected.ext}`;
    await writeUploadFile(relativePath, file.buffer);
    await pool.query('UPDATE books SET cover_path = ? WHERE id = ?', [relativePath, id]);
    await removeUploadFile(book.cover_path as string | null | undefined);
    await writeAudit(pool, {
      actorId: actor.userId,
      action: 'BOOK_COVER_UPDATED',
      resourceType: 'book',
      resourceId: id,
      req,
    });
    res.json({ data: await loadBookSummary(id) });
  }),
);

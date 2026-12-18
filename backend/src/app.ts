import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { AppError, asyncRoute, errorHandler, notFoundHandler } from './http/errors.js';
import { csrfProtection, loadSession } from './middleware/session.js';
import { adminRouter } from './routes/admin.js';
import { attachmentsRouter, chatRouter } from './routes/chat.js';
import { authRouter } from './routes/auth.js';
import { booksRouter, categoriesRouter } from './routes/books.js';
import { favoritesRouter } from './routes/favorites.js';
import { profileRouter } from './routes/profile.js';
import { staffBooksRouter } from './routes/staffBooks.js';
import { staffRouter } from './routes/staff.js';
import { transactionsRouter } from './routes/transactions.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );
  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(loadSession);
  app.use(csrfProtection);

  app.get(
    '/api/health',
    asyncRoute(async (_req, res) => {
      try {
        await pool.query('SELECT 1');
      } catch {
        throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is unavailable');
      }
      res.json({ data: { status: 'ok', database: 'ok' } });
    }),
  );

  // Public catalog (optional session adds isFavorite).
  app.use('/api/auth', authRouter);
  app.use('/api/books', booksRouter);
  app.use('/api/categories', categoriesRouter);

  app.use('/api/profile', profileRouter);
  app.use('/api/favorites', favoritesRouter);
  app.use('/api/transactions', transactionsRouter);
  app.use('/api/chat', chatRouter);
  app.use('/api/attachments', attachmentsRouter);
  // Book-management routes live under /api/staff/books and /api/staff/copies; mount them first.
  app.use('/api/staff', staffBooksRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

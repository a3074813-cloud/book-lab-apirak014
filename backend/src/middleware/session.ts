import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { AppError } from '../http/errors.js';
import { randomToken, safeEqual, sha256Hex } from '../utils/crypto.js';

export type Role = 'USER' | 'STAFF' | 'ADMIN';

export interface AuthContext {
  sessionId: string;
  userId: number;
  username: string;
  role: Role;
  displayName: string;
  csrfToken: string;
  mustChangePassword: boolean;
  idleTimeoutSeconds: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function parseUtc(value: string): number {
  return Date.parse(`${value.replace(' ', 'T')}Z`);
}

/**
 * Load the server-side session from the HttpOnly cookie.
 * Enforces idle timeout, absolute expiry and disabled accounts.
 */
export async function loadSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[config.session.cookieName] as string | undefined;
    if (!token || token.length > 200) {
      next();
      return;
    }
    const sessionId = sha256Hex(token);
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT s.id AS session_id, s.user_id, s.csrf_token, s.last_seen_at, s.expires_at,
              u.username, u.role, u.status, u.must_change_password, p.display_name
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN user_profiles p ON p.user_id = s.user_id
        WHERE s.id = ?`,
      [sessionId],
    );
    const row = rows[0];
    if (!row) {
      res.clearCookie(config.session.cookieName, { path: '/' });
      next();
      return;
    }

    const now = Date.now();
    const expiresAt = parseUtc(String(row.expires_at));
    const lastSeenAt = parseUtc(String(row.last_seen_at));
    const idleTimeoutMs = config.session.idleMinutes * 60_000;
    const expired = now >= expiresAt || now - lastSeenAt >= idleTimeoutMs || row.status !== 'ACTIVE';

    if (expired) {
      await pool.query('DELETE FROM sessions WHERE id = ?', [sessionId]);
      res.clearCookie(config.session.cookieName, { path: '/' });
      next();
      return;
    }

    await pool.query('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [sessionId]);

    req.auth = {
      sessionId,
      userId: Number(row.user_id),
      username: String(row.username),
      role: row.role as Role,
      displayName: String(row.display_name ?? row.username),
      csrfToken: String(row.csrf_token),
      mustChangePassword: Boolean(row.must_change_password),
      idleTimeoutSeconds: config.session.idleMinutes * 60,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export async function createSession(
  req: Request,
  res: Response,
  userId: number,
  remember: boolean,
): Promise<{ csrfToken: string }> {
  const token = randomToken(32);
  const sessionId = sha256Hex(token);
  const csrfToken = randomToken(32);
  const hours = remember ? config.session.rememberDays * 24 : config.session.absoluteHours;

  await pool.query(
    `INSERT INTO sessions (id, user_id, csrf_token, ip_address, user_agent, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? HOUR))`,
    [sessionId, userId, csrfToken, req.ip ?? null, req.get('user-agent')?.slice(0, 255) ?? null, hours],
  );

  res.cookie(config.session.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.session.cookieSecure,
    path: '/',
    ...(remember ? { maxAge: hours * 3_600_000 } : {}),
  });
  return { csrfToken };
}

export async function destroyCurrentSession(req: Request, res: Response): Promise<void> {
  if (req.auth) {
    await pool.query('DELETE FROM sessions WHERE id = ?', [req.auth.sessionId]);
  }
  res.clearCookie(config.session.cookieName, { path: '/' });
}

export function requireAuth(options: { allowPasswordChange?: boolean } = {}) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (req.auth.mustChangePassword && !options.allowPasswordChange) {
      next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password first'));
      return;
    }
    next();
  };
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
      return;
    }
    if (req.auth.mustChangePassword) {
      next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password first'));
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action'));
      return;
    }
    next();
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection:
 *  - Rejects cross-origin unsafe requests (Origin header check).
 *  - For authenticated sessions, requires the per-session X-CSRF-Token header.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const origin = req.get('origin');
  if (origin && origin !== config.frontendOrigin) {
    next(new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Request origin is not allowed'));
    return;
  }
  if (req.auth) {
    const headerToken = req.get('x-csrf-token') ?? '';
    if (!headerToken || !safeEqual(headerToken, req.auth.csrfToken)) {
      next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF token'));
      return;
    }
  }
  next();
}

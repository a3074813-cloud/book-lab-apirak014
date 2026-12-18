import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { createSession, destroyCurrentSession, requireAuth } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import { hashPassword, verifyDummy, verifyPassword } from '../services/passwords.js';
import { passwordSchema } from '../utils/validate.js';

export const authRouter = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1).max(50),
  password: z.string().min(1).max(128),
  remember: z.boolean().optional().default(false),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
});

interface AuthUserRow extends RowDataPacket {
  id: number;
  username: string;
  password_hash: string;
  role: string;
  status: string;
  must_change_password: number;
  display_name: string | null;
  avatar_path: string | null;
}

function parseUtcMs(value: string): number {
  return Date.parse(`${value.replace(' ', 'T')}Z`);
}

async function recordAttempt(identifierType: 'USERNAME' | 'IP', identifier: string, success: boolean, ip: string) {
  await pool.query(
    'INSERT INTO login_attempts (identifier_type, identifier, success, ip_address) VALUES (?, ?, ?, ?)',
    [identifierType, identifier.slice(0, 255), success ? 1 : 0, ip.slice(0, 45)],
  );
}

async function isLocked(identifierType: 'USERNAME' | 'IP', identifier: string): Promise<boolean> {
  const { maxFailures, windowMinutes, lockoutMinutes } = config.loginPolicy;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS failures, MAX(created_at) AS last_failure
       FROM login_attempts
      WHERE identifier_type = ? AND identifier = ? AND success = 0
        AND created_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? MINUTE)`,
    [identifierType, identifier, windowMinutes],
  );
  const failures = Number(rows[0]?.failures ?? 0);
  if (failures < maxFailures) return false;
  const lastFailure = rows[0]?.last_failure ? parseUtcMs(String(rows[0].last_failure)) : 0;
  return lastFailure + lockoutMinutes * 60_000 > Date.now();
}

function publicUser(row: { id: number; username: string; role: string; display_name: string | null; must_change_password: number | boolean; avatar_path?: string | null }) {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    displayName: row.display_name ?? row.username,
    mustChangePassword: Boolean(row.must_change_password),
    avatarUrl: row.avatar_path ? `/api/profile/avatar?v=${encodeURIComponent(String(row.avatar_path))}` : null,
  };
}

authRouter.post(
  '/login',
  asyncRoute(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const username = input.username.toLowerCase();
    const ip = (req.ip ?? 'unknown').slice(0, 45);

    const lockedByUser = await isLocked('USERNAME', username);
    const lockedByIp = await isLocked('IP', ip);
    if (lockedByUser || lockedByIp) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed login attempts. Try again later.');
    }

    const [rows] = await pool.query<AuthUserRow[]>(
      `SELECT u.id, u.username, u.password_hash, u.role, u.status, u.must_change_password,
              p.display_name, p.avatar_path
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.username = ?`,
      [username],
    );
    const user = rows[0];

    if (!user) {
      await verifyDummy(input.password);
      await recordAttempt('USERNAME', username, false, ip);
      await recordAttempt('IP', ip, false, ip);
      await writeAudit(pool, { actorId: null, action: 'LOGIN_FAILED', metadata: { username }, req });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    const passwordOk = await verifyPassword(user.password_hash, input.password);
    if (!passwordOk || user.status !== 'ACTIVE') {
      await recordAttempt('USERNAME', username, false, ip);
      await recordAttempt('IP', ip, false, ip);
      await writeAudit(pool, {
        actorId: Number(user.id),
        action: 'LOGIN_FAILED',
        resourceType: 'user',
        resourceId: Number(user.id),
        metadata: { reason: passwordOk ? 'account_disabled' : 'bad_password' },
        req,
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid username or password');
    }

    await pool.query('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [user.id]);
    await pool.query("DELETE FROM login_attempts WHERE identifier_type = 'USERNAME' AND identifier = ? AND success = 0", [username]);

    const { csrfToken } = await createSession(req, res, Number(user.id), input.remember);
    await writeAudit(pool, { actorId: Number(user.id), action: 'LOGIN', resourceType: 'user', resourceId: Number(user.id), req });

    res.json({ data: { user: publicUser(user), csrfToken } });
  }),
);

authRouter.post(
  '/logout',
  asyncRoute(async (req, res) => {
    if (req.auth) {
      await writeAudit(pool, {
        actorId: req.auth.userId,
        action: 'LOGOUT',
        resourceType: 'user',
        resourceId: req.auth.userId,
        req,
      });
    }
    await destroyCurrentSession(req, res);
    res.status(204).end();
  }),
);

authRouter.get(
  '/me',
  asyncRoute(async (req, res) => {
    if (!req.auth) {
      res.json({ data: { user: null, csrfToken: null } });
      return;
    }
    const [rows] = await pool.query<AuthUserRow[]>(
      `SELECT u.id, u.username, u.role, u.status, u.must_change_password, p.display_name, p.avatar_path
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`,
      [req.auth.userId],
    );
    const user = rows[0];
    if (!user) {
      await destroyCurrentSession(req, res);
      res.json({ data: { user: null, csrfToken: null } });
      return;
    }
    res.json({ data: { user: publicUser(user), csrfToken: req.auth.csrfToken } });
  }),
);

authRouter.post(
  '/change-password',
  requireAuth({ allowPasswordChange: true }),
  asyncRoute(async (req, res) => {
    const auth = req.auth!;
    const input = changePasswordSchema.parse(req.body);
    const [rows] = await pool.query<AuthUserRow[]>('SELECT id, password_hash FROM users WHERE id = ?', [auth.userId]);
    const user = rows[0];
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');

    const matches = await verifyPassword(user.password_hash, input.currentPassword);
    if (!matches) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
    }
    if (input.currentPassword === input.newPassword) {
      throw new AppError(400, 'PASSWORD_REUSED', 'New password must be different from the current password');
    }

    const newHash = await hashPassword(input.newPassword);
    await pool.query('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [newHash, auth.userId]);
    // Revoke every other session of this account.
    await pool.query('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [auth.userId, auth.sessionId]);
    await writeAudit(pool, {
      actorId: auth.userId,
      action: 'PASSWORD_CHANGED',
      resourceType: 'user',
      resourceId: auth.userId,
      req,
    });
    res.status(204).end();
  }),
);

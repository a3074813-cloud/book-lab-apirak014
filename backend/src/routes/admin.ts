import { Router } from 'express';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { requireRole } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import { hashPassword } from '../services/passwords.js';
import { generateTemporaryPassword } from '../utils/crypto.js';
import { escapeLike, likePattern } from '../utils/sql.js';
import { dateOnlySchema, emailSchema, parseId, passwordSchema, usernameSchema } from '../utils/validate.js';

export const adminRouter = Router();
adminRouter.use(requireRole('ADMIN'));

interface UserListRow extends RowDataPacket {
  id: number;
  username: string;
  role: string;
  status: string;
  must_change_password: number;
  created_at: string;
  last_login_at: string | null;
  display_name: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
}

function mapAdminUser(row: UserListRow) {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    status: row.status,
    mustChangePassword: Boolean(row.must_change_password),
    displayName: row.display_name ?? row.username,
    fullName: row.full_name ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? null,
  };
}

async function loadAdminUser(id: number | unknown) {
  const [rows] = await pool.query<UserListRow[]>(
    `SELECT u.id, u.username, u.role, u.status, u.must_change_password, u.created_at, u.last_login_at,
            p.display_name, p.full_name, p.email, p.phone
       FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE u.id = ?`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return mapAdminUser(row);
}

const nullableText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null));

// ---------------------------------------------------------------------------
// List users
// ---------------------------------------------------------------------------
const usersQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  role: z.enum(['USER', 'STAFF', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

adminRouter.get(
  '/users',
  asyncRoute(async (req, res) => {
    const query = usersQuerySchema.parse(req.query);
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (query.search) {
      const pattern = likePattern(query.search);
      where.push(
        "(u.username LIKE ? ESCAPE '\\\\' OR COALESCE(p.display_name, '') LIKE ? ESCAPE '\\\\' OR COALESCE(p.full_name, '') LIKE ? ESCAPE '\\\\')",
      );
      params.push(pattern, pattern, pattern);
    }
    if (query.role) {
      where.push('u.role = ?');
      params.push(query.role);
    }
    if (query.status) {
      where.push('u.status = ?');
      params.push(query.status);
    }
    const whereSql = where.join(' AND ');
    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE ${whereSql}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;
    const [rows] = await pool.query<UserListRow[]>(
      `SELECT u.id, u.username, u.role, u.status, u.must_change_password, u.created_at, u.last_login_at,
              p.display_name, p.full_name, p.email, p.phone
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE ${whereSql}
        ORDER BY u.created_at DESC, u.id DESC
        LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    res.json({
      data: {
        items: rows.map(mapAdminUser),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

// ---------------------------------------------------------------------------
// Create user
// ---------------------------------------------------------------------------
const createUserSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(100),
  fullName: nullableText(150),
  email: z
    .union([emailSchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
  role: z.enum(['USER', 'STAFF', 'ADMIN']).optional().default('USER'),
});

adminRouter.post(
  '/users',
  asyncRoute(async (req, res) => {
    const input = createUserSchema.parse(req.body);
    const actor = req.auth!;
    const username = input.username.toLowerCase();
    const passwordHash = await hashPassword(input.password);

    const userId = await withTransaction(async (conn) => {
      const [existing] = await conn.query<RowDataPacket[]>('SELECT id FROM users WHERE username = ?', [username]);
      if (existing[0]) throw new AppError(409, 'USERNAME_TAKEN', 'Username is already in use');

      const [result] = await conn.query<ResultSetHeader>(
        'INSERT INTO users (username, password_hash, role, status, must_change_password) VALUES (?, ?, ?, ?, 1)',
        [username, passwordHash, input.role, 'ACTIVE'],
      );
      const newId = result.insertId;
      await conn.query('INSERT INTO user_profiles (user_id, display_name, full_name, email) VALUES (?, ?, ?, ?)', [
        newId,
        input.displayName,
        input.fullName ?? null,
        input.email ?? null,
      ]);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'USER_CREATED',
        resourceType: 'user',
        resourceId: newId,
        newState: 'ACTIVE',
        metadata: { username, role: input.role },
        req,
      });
      return newId;
    });

    res.status(201).json({ data: await loadAdminUser(userId) });
  }),
);

// ---------------------------------------------------------------------------
// Update user (profile fields, role, status)
// ---------------------------------------------------------------------------
const updateUserSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  fullName: nullableText(150),
  email: z
    .union([emailSchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
  role: z.enum(['USER', 'STAFF', 'ADMIN']).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});

adminRouter.patch(
  '/users/:id',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const input = updateUserSchema.parse(req.body);
    const actor = req.auth!;

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT id, username, role, status FROM users WHERE id = ? FOR UPDATE', [id]);
      const target = rows[0];
      if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

      const nextRole = input.role ?? String(target.role);
      const nextStatus = input.status ?? String(target.status);

      if (id === actor.userId) {
        if (nextRole !== target.role) throw new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot change your own role');
        if (nextStatus === 'DISABLED') throw new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot disable your own account');
      }

      const removingAdmin = target.role === 'ADMIN' && (nextRole !== 'ADMIN' || nextStatus !== 'ACTIVE');
      if (removingAdmin) {
        const [adminCount] = await conn.query<RowDataPacket[]>(
          "SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND id <> ?",
          [id],
        );
        if (Number(adminCount[0]?.count ?? 0) === 0) {
          throw new AppError(409, 'LAST_ADMIN', 'At least one active administrator must remain');
        }
      }

      await conn.query('UPDATE users SET role = ?, status = ? WHERE id = ?', [nextRole, nextStatus, id]);
      if (nextStatus === 'DISABLED') {
        await conn.query('DELETE FROM sessions WHERE user_id = ?', [id]);
      }

      if (input.displayName !== undefined || input.fullName !== undefined || input.email !== undefined) {
        const [profileRows] = await conn.query<RowDataPacket[]>(
          'SELECT display_name, full_name, email FROM user_profiles WHERE user_id = ? FOR UPDATE',
          [id],
        );
        const current = profileRows[0];
        const displayName = input.displayName ?? (current?.display_name as string | undefined) ?? String(target.username);
        const fullName = input.fullName === undefined ? (current?.full_name ?? null) : input.fullName;
        const email = input.email === undefined ? (current?.email ?? null) : input.email;
        await conn.query(
          `INSERT INTO user_profiles (user_id, display_name, full_name, email) VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), full_name = VALUES(full_name), email = VALUES(email)`,
          [id, displayName, fullName, email],
        );
      }

      const changedProfile = ['displayName', 'fullName', 'email'].filter((key) => input[key as keyof typeof input] !== undefined);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'USER_UPDATED',
        resourceType: 'user',
        resourceId: id,
        previousState: `${target.role}/${target.status}`,
        newState: `${nextRole}/${nextStatus}`,
        metadata: { changedProfile },
        req,
      });
    });

    res.json({ data: await loadAdminUser(id) });
  }),
);

// ---------------------------------------------------------------------------
// Reset password (temporary password shown once, never stored in plain text)
// ---------------------------------------------------------------------------
adminRouter.post(
  '/users/:id/reset-password',
  asyncRoute(async (req, res) => {
    const id = parseId(req.params.id);
    const actor = req.auth!;

    const temporaryPassword = generateTemporaryPassword(16);
    const passwordHash = await hashPassword(temporaryPassword);

    const username = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>('SELECT id, username FROM users WHERE id = ? FOR UPDATE', [id]);
      const target = rows[0];
      if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');

      await conn.query('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', [passwordHash, id]);
      await conn.query('DELETE FROM sessions WHERE user_id = ?', [id]);
      await conn.query('INSERT INTO password_reset_records (user_id, admin_id) VALUES (?, ?)', [id, actor.userId]);
      await writeAudit(conn, {
        actorId: actor.userId,
        action: 'PASSWORD_RESET',
        resourceType: 'user',
        resourceId: id,
        metadata: { username: target.username },
        req,
      });
      return String(target.username);
    });

    res.json({ data: { userId: id, username, temporaryPassword } });
  }),
);

// ---------------------------------------------------------------------------
// Audit logs (read-only)
// ---------------------------------------------------------------------------
const auditQuerySchema = z.object({
  action: z.string().trim().max(100).optional().default(''),
  actorId: z.coerce.number().int().positive().optional(),
  dateFrom: dateOnlySchema.optional(),
  dateTo: dateOnlySchema.optional(),
  page: z.coerce.number().int().min(1).max(100_000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});

function toUtc(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

adminRouter.get(
  '/audit-logs',
  asyncRoute(async (req, res) => {
    const query = auditQuerySchema.parse(req.query);
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (query.action) {
      where.push("a.action LIKE ? ESCAPE '\\\\'");
      params.push(`%${escapeLike(query.action)}%`);
    }
    if (query.actorId) {
      where.push('a.actor_id = ?');
      params.push(query.actorId);
    }
    if (query.dateFrom) {
      where.push('a.created_at >= ?');
      params.push(toUtc(new Date(`${query.dateFrom}T00:00:00+07:00`)));
    }
    if (query.dateTo) {
      const end = new Date(`${query.dateTo}T00:00:00+07:00`);
      end.setUTCDate(end.getUTCDate() + 1);
      where.push('a.created_at < ?');
      params.push(toUtc(end));
    }
    const whereSql = where.join(' AND ');
    const [countRows] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM audit_logs a WHERE ${whereSql}`, params);
    const total = Number(countRows[0]?.total ?? 0);
    const offset = (query.page - 1) * query.pageSize;
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT a.id, a.actor_id, a.action, a.resource_type, a.resource_id, a.previous_state, a.new_state,
              a.metadata, a.ip_address, a.created_at,
              COALESCE(p.display_name, u.username) AS actor_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         LEFT JOIN user_profiles p ON p.user_id = a.actor_id
        WHERE ${whereSql}
        ORDER BY a.id DESC
        LIMIT ? OFFSET ?`,
      [...params, query.pageSize, offset],
    );
    res.json({
      data: {
        items: rows.map((row) => {
          let metadata: unknown = null;
          if (row.metadata !== null && row.metadata !== undefined) {
            try {
              metadata = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
            } catch {
              metadata = null;
            }
          }
          return {
            id: Number(row.id),
            actorId: row.actor_id === null ? null : Number(row.actor_id),
            actorName: (row.actor_name as string | null) ?? null,
            action: String(row.action),
            resourceType: (row.resource_type as string | null) ?? null,
            resourceId: row.resource_id === null ? null : String(row.resource_id),
            previousState: (row.previous_state as string | null) ?? null,
            newState: (row.new_state as string | null) ?? null,
            metadata,
            createdAt: String(row.created_at),
          };
        }),
        pagination: { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) },
      },
    });
  }),
);

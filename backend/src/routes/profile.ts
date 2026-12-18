import fs from 'node:fs/promises';
import { Router } from 'express';
import type { RowDataPacket } from 'mysql2/promise';
import { z } from 'zod';
import { pool, withTransaction } from '../db/pool.js';
import { AppError, asyncRoute } from '../http/errors.js';
import { imageUpload, removeUploadFile, resolveUploadPath, writeUploadFile } from '../http/upload.js';
import { requireAuth } from '../middleware/session.js';
import { writeAudit } from '../services/audit.js';
import { randomToken } from '../utils/crypto.js';
import { detectImageType } from '../utils/files.js';
import { dateOnlySchema, emailSchema, phoneSchema, postalCodeSchema } from '../utils/validate.js';

export const profileRouter = Router();

profileRouter.use(requireAuth());

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null));

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  fullName: optionalText(150),
  phone: z
    .union([phoneSchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
  email: z
    .union([emailSchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
  birthDate: z
    .union([dateOnlySchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value === undefined ? undefined : value ? value : null)),
  address: z
    .object({
      subdistrict: optionalText(100),
      district: optionalText(100),
      province: optionalText(100),
      postalCode: z
        .union([postalCodeSchema, z.literal(''), z.null()])
        .optional()
        .transform((value) => (value === undefined ? undefined : value ? value : null)),
    })
    .optional(),
});

async function loadProfile(userId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT u.id, u.username, u.role, u.status, u.must_change_password, u.created_at, u.last_login_at,
            p.display_name, p.full_name, p.phone, p.email, p.birth_date, p.avatar_path,
            a.subdistrict, a.district, a.province, a.postal_code
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       LEFT JOIN user_addresses a ON a.user_id = u.id
      WHERE u.id = ?`,
    [userId],
  );
  const row = rows[0];
  if (!row) throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  return {
    id: Number(row.id),
    username: row.username as string,
    role: row.role as string,
    status: row.status as string,
    mustChangePassword: Boolean(row.must_change_password),
    displayName: (row.display_name as string | null) ?? (row.username as string),
    fullName: (row.full_name as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    birthDate: (row.birth_date as string | null) ?? null,
    avatarUrl: row.avatar_path ? `/api/profile/avatar?v=${encodeURIComponent(String(row.avatar_path))}` : null,
    address: {
      subdistrict: (row.subdistrict as string | null) ?? null,
      district: (row.district as string | null) ?? null,
      province: (row.province as string | null) ?? null,
      postalCode: (row.postal_code as string | null) ?? null,
    },
    createdAt: row.created_at as string,
    lastLoginAt: (row.last_login_at as string | null) ?? null,
  };
}

profileRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    res.json({ data: await loadProfile(req.auth!.userId) });
  }),
);

profileRouter.put(
  '/',
  asyncRoute(async (req, res) => {
    const input = profileSchema.parse(req.body);
    const userId = req.auth!.userId;

    await withTransaction(async (conn) => {
      await conn.query(
        `INSERT INTO user_profiles (user_id, display_name, full_name, phone, email, birth_date)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), full_name = VALUES(full_name),
           phone = VALUES(phone), email = VALUES(email), birth_date = VALUES(birth_date)`,
        [userId, input.displayName, input.fullName ?? null, input.phone ?? null, input.email ?? null, input.birthDate ?? null],
      );
      if (input.address) {
        const [existing] = await conn.query<RowDataPacket[]>('SELECT * FROM user_addresses WHERE user_id = ?', [userId]);
        const old = existing[0];
        const next = {
          subdistrict: input.address.subdistrict === undefined ? (old?.subdistrict ?? null) : input.address.subdistrict,
          district: input.address.district === undefined ? (old?.district ?? null) : input.address.district,
          province: input.address.province === undefined ? (old?.province ?? null) : input.address.province,
          postalCode: input.address.postalCode === undefined ? (old?.postal_code ?? null) : input.address.postalCode,
        };
        await conn.query(
          `INSERT INTO user_addresses (user_id, subdistrict, district, province, postal_code)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE subdistrict = VALUES(subdistrict), district = VALUES(district),
             province = VALUES(province), postal_code = VALUES(postal_code)`,
          [userId, next.subdistrict, next.district, next.province, next.postalCode],
        );
      }
      await writeAudit(conn, {
        actorId: userId,
        action: 'PROFILE_UPDATED',
        resourceType: 'user',
        resourceId: userId,
        req,
      });
    });

    res.json({ data: await loadProfile(userId) });
  }),
);

profileRouter.post(
  '/avatar',
  imageUpload.single('avatar'),
  asyncRoute(async (req, res) => {
    const userId = req.auth!.userId;
    const file = req.file;
    if (!file) throw new AppError(400, 'FILE_REQUIRED', 'An image file is required');
    const detected = detectImageType(file.buffer);
    if (!detected) throw new AppError(415, 'UNSUPPORTED_FILE_TYPE', 'Only JPEG, PNG, GIF or WebP images are allowed');
    if (file.size > detected.maxBytes) throw new AppError(413, 'FILE_TOO_LARGE', 'Image is too large');

    const relativePath = `avatars/${randomToken(18)}.${detected.ext}`;
    await writeUploadFile(relativePath, file.buffer);
    const [previous] = await pool.query<RowDataPacket[]>('SELECT avatar_path FROM user_profiles WHERE user_id = ?', [userId]);
    await pool.query(
      `INSERT INTO user_profiles (user_id, display_name, avatar_path)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE avatar_path = VALUES(avatar_path)`,
      [userId, req.auth!.displayName, relativePath],
    );
    await removeUploadFile(previous[0]?.avatar_path as string | undefined);
    await writeAudit(pool, { actorId: userId, action: 'AVATAR_UPDATED', resourceType: 'user', resourceId: userId, req });
    res.json({ data: await loadProfile(userId) });
  }),
);

profileRouter.get(
  '/avatar',
  asyncRoute(async (req, res) => {
    const [rows] = await pool.query<RowDataPacket[]>('SELECT avatar_path FROM user_profiles WHERE user_id = ?', [req.auth!.userId]);
    const avatarPath = rows[0]?.avatar_path as string | null | undefined;
    if (!avatarPath) throw new AppError(404, 'AVATAR_NOT_FOUND', 'No profile picture');
    const fullPath = resolveUploadPath(avatarPath);
    try {
      await fs.access(fullPath);
    } catch {
      throw new AppError(404, 'AVATAR_NOT_FOUND', 'No profile picture');
    }
    const ext = fullPath.split('.').pop()?.toLowerCase();
    const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  }),
);

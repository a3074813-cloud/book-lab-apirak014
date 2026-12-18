import { z } from 'zod';
import { AppError } from '../http/errors.js';
import { isDateOnly } from './dates.js';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), 'Password must contain a letter and a number');

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must be at most 30 characters')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, dot, dash and underscore');

export const dateOnlySchema = z.string().refine(isDateOnly, 'Expected a valid date (YYYY-MM-DD)');

export const emailSchema = z.string().trim().email('Invalid email').max(255);

export const phoneSchema = z
  .string()
  .trim()
  .min(6, 'Phone number is too short')
  .max(20, 'Phone number is too long')
  .regex(/^[0-9+\-\s()]+$/, 'Phone number contains invalid characters');

export const phoneDigits10Schema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, 'Phone number must be exactly 10 digits');

export const postalCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{5}$/, 'Postal code must be 5 digits');

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function parseId(raw: unknown, code = 'INVALID_ID', message = 'Invalid identifier'): number {
  const value = typeof raw === 'string' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER) {
    throw new AppError(400, code, message);
  }
  return value;
}

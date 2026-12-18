import 'dotenv/config';
import path from 'node:path';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Environment variable ${name} must be a positive integer`);
  }
  return value;
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: int('PORT', 4000),
  host: process.env.HOST ?? '127.0.0.1',
  trustProxy: process.env.TRUST_PROXY === 'true',
  db: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: int('DB_PORT', 3306),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: process.env.DB_NAME ?? 'booklab',
  },
  uploadDir: path.resolve(process.env.UPLOAD_DIR ?? path.join(process.cwd(), 'uploads')),
  migrationsDir: path.resolve(process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), '..', 'database', 'migrations')),
  maxUploadMb: int('MAX_UPLOAD_MB', 25),
  session: {
    idleMinutes: int('SESSION_IDLE_MINUTES', 30),
    absoluteHours: int('SESSION_ABSOLUTE_HOURS', 12),
    rememberDays: int('SESSION_REMEMBER_DAYS', 7),
    cookieName: 'bl_session',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
  },
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  loginPolicy: {
    maxFailures: 5,
    windowMinutes: 15,
    lockoutMinutes: 15,
  },
  lateFeePerDay: 25,
  maxBorrowDays: 7,
} as const;

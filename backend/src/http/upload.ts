import path from 'node:path';
import fs from 'node:fs/promises';
import multer from 'multer';
import { config } from '../config.js';
import { AppError } from './errors.js';

export const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 4 },
});

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

/** Resolve a stored relative path and make sure it stays inside the upload directory. */
export function resolveUploadPath(relativePath: string): string {
  const root = path.resolve(config.uploadDir);
  const full = path.resolve(root, relativePath);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new AppError(400, 'INVALID_PATH', 'Invalid file path');
  }
  return full;
}

export async function writeUploadFile(relativePath: string, data: Buffer): Promise<void> {
  const full = resolveUploadPath(relativePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data, { flag: 'wx' });
}

export async function removeUploadFile(relativePath: string | null | undefined): Promise<void> {
  if (!relativePath) return;
  try {
    await fs.unlink(resolveUploadPath(relativePath));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      console.error('[uploads] could not remove file', relativePath, error);
    }
  }
}

export async function ensureUploadDirs(): Promise<void> {
  for (const dir of ['avatars', 'covers', 'chat']) {
    await fs.mkdir(path.join(config.uploadDir, dir), { recursive: true });
  }
}

export async function storedFileExists(relativePath: string): Promise<boolean> {
  try {
    await fs.access(resolveUploadPath(relativePath));
    return true;
  } catch {
    return false;
  }
}

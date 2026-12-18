import { createApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { ensureUploadDirs } from './http/upload.js';

async function main(): Promise<void> {
  await ensureUploadDirs();
  const executed = await runMigrations();
  if (executed.length > 0) {
    console.log(`[boot] applied migrations: ${executed.join(', ')}`);
  }

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    console.log(`[boot] book-lab backend listening on http://${config.host}:${config.port} (${config.env})`);
  });

  // Housekeeping: remove expired sessions and stale login attempts every 15 minutes.
  const cleanupTimer = setInterval(() => {
    pool
      .query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()')
      .then(() => pool.query("DELETE FROM login_attempts WHERE created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)"))
      .catch((error) => console.error('[cleanup] failed', error));
  }, 15 * 60_000);
  cleanupTimer.unref();

  const shutdown = (signal: string) => {
    console.log(`[shutdown] ${signal} received, closing server`);
    clearInterval(cleanupTimer);
    server.close(() => {
      pool
        .end()
        .catch((error) => console.error('[shutdown] pool close failed', error))
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  console.error('[boot] fatal', error);
  process.exit(1);
});

import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { pool } from './pool.js';

async function ensureMigrationsTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) NOT NULL,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (version)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

export async function runMigrations(): Promise<string[]> {
  await ensureMigrationsTable();
  const [appliedRows] = await pool.query<import('mysql2/promise').RowDataPacket[]>(
    'SELECT version FROM schema_migrations',
  );
  const applied = new Set(appliedRows.map((row) => String(row.version)));
  const files = (await fs.readdir(config.migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
  const executed: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await fs.readFile(path.join(config.migrationsDir, file), 'utf8');
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // mysql2 runs with multipleStatements disabled: strip comment lines, then split statements.
      const cleaned = sql
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n');
      const statements = cleaned
        .split(/;\s*(?:\r?\n|$)/)
        .map((statement) => statement.trim())
        .filter((statement) => statement.length > 0);
      for (const statement of statements) {
        await conn.query(statement);
      }
      await conn.query('INSERT INTO schema_migrations (version) VALUES (?)', [file]);
      await conn.commit();
      executed.push(file);
      console.log(`[migrate] applied ${file}`);
    } catch (error) {
      await conn.rollback();
      console.error(`[migrate] failed on ${file}`, error);
      throw error;
    } finally {
      conn.release();
    }
  }
  return executed;
}

const isDirectRun = process.argv[1] ? process.argv[1].endsWith('migrate.js') || process.argv[1].endsWith('migrate.ts') : false;
if (isDirectRun) {
  runMigrations()
    .then(async (executed) => {
      console.log(`[migrate] done, ${executed.length} migration(s) applied`);
      await pool.end();
    })
    .catch(async (error) => {
      console.error('[migrate] fatal', error);
      await pool.end().catch(() => undefined);
      process.exit(1);
    });
}

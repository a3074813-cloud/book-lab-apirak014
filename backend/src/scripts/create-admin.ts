/**
 * Create the first administrator account safely.
 *
 * Usage (inside Docker):
 *   docker compose exec backend node dist/scripts/create-admin.js \
 *     --username admin --name "System Administrator"
 *   (password is read from ADMIN_INITIAL_PASSWORD, or passed with --password)
 *
 * The password is validated against the password policy and stored only as an
 * Argon2id hash. Nothing secret is printed or written to the audit log.
 */
import { pool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { hashPassword } from '../services/passwords.js';
import { writeAudit } from '../services/audit.js';
import { usernameSchema, passwordSchema } from '../utils/validate.js';

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1] && !process.argv[index + 1]!.startsWith('--')) {
    return process.argv[index + 1];
  }
  const prefixed = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return prefixed ? prefixed.slice(name.length + 3) : undefined;
}

async function main(): Promise<void> {
  const rawUsername = readArg('username') ?? process.env.ADMIN_USERNAME;
  const rawPassword = readArg('password') ?? process.env.ADMIN_INITIAL_PASSWORD;
  const displayName = readArg('name') ?? 'Administrator';
  const fullName = readArg('full-name') ?? null;

  if (!rawUsername || !rawPassword) {
    console.error(
      'Usage: node dist/scripts/create-admin.js --username <name> --name "<display name>"\n' +
        'Password: pass --password <secret> or set ADMIN_INITIAL_PASSWORD in the environment.',
    );
    process.exit(1);
  }

  const username = usernameSchema.parse(rawUsername).toLowerCase();
  passwordSchema.parse(rawPassword);

  await runMigrations();

  const [existing] = await pool.query<import('mysql2/promise').RowDataPacket[]>('SELECT id FROM users WHERE username = ?', [username]);
  if (existing[0]) {
    console.error(`User "${username}" already exists. Nothing was changed.`);
    process.exit(1);
  }

  const passwordHash = await hashPassword(rawPassword);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query<import('mysql2/promise').ResultSetHeader>(
      "INSERT INTO users (username, password_hash, role, status, must_change_password) VALUES (?, ?, 'ADMIN', 'ACTIVE', 0)",
      [username, passwordHash],
    );
    const userId = result.insertId;
    await conn.query('INSERT INTO user_profiles (user_id, display_name, full_name) VALUES (?, ?, ?)', [
      userId,
      displayName.slice(0, 100),
      fullName,
    ]);
    await writeAudit(conn, {
      actorId: userId,
      action: 'ADMIN_BOOTSTRAPPED',
      resourceType: 'user',
      resourceId: userId,
      newState: 'ACTIVE',
      metadata: { username, role: 'ADMIN' },
    });
    await conn.commit();
    console.log(`Administrator "${username}" created (id ${userId}).`);
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

main()
  .then(async () => {
    await pool.end();
  })
  .catch(async (error) => {
    console.error('Could not create administrator:', error instanceof Error ? error.message : error);
    await pool.end().catch(() => undefined);
    process.exit(1);
  });

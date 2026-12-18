import type { Pool, PoolConnection } from 'mysql2/promise';
import type { Request } from 'express';

export interface AuditInput {
  actorId: number | null;
  action: string;
  resourceType?: string | null;
  resourceId?: string | number | null;
  previousState?: string | null;
  newState?: string | null;
  metadata?: Record<string, unknown> | null;
  req?: Request;
}

/** Append an audit row. Never pass passwords, session tokens or secrets in metadata. */
export async function writeAudit(db: Pool | PoolConnection, input: AuditInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs
       (actor_id, action, resource_type, resource_id, previous_state, new_state, metadata, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.actorId,
      input.action,
      input.resourceType ?? null,
      input.resourceId === undefined || input.resourceId === null ? null : String(input.resourceId),
      input.previousState ?? null,
      input.newState ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
      input.req?.ip ?? null,
      input.req?.get('user-agent')?.slice(0, 255) ?? null,
    ],
  );
}

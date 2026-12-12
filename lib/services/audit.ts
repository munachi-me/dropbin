import { query } from "@/lib/db";

export interface AuditEntry {
  id: string;
  adminId: string | null;
  adminUsername: string | null;
  actor: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export async function recordAudit(input: {
  adminId?: string | null;
  actor?: "admin" | "system" | "guest";
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipHash?: string | null;
}): Promise<void> {
  await query(
    `INSERT INTO audit_logs (admin_id, actor, action, target_type, target_id, metadata, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      input.adminId ?? null,
      input.actor ?? (input.adminId ? "admin" : "system"),
      input.action,
      input.targetType ?? null,
      input.targetId ?? null,
      JSON.stringify(input.metadata ?? {}),
      input.ipHash ?? null,
    ],
  );
}

export async function listAudit(options: {
  page?: number;
  pageSize?: number;
  action?: string;
  adminId?: string;
  search?: string;
}): Promise<{ entries: AuditEntry[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 25));
  const params: unknown[] = [];
  const clauses: string[] = [];
  if (options.action) {
    params.push(options.action);
    clauses.push(`a.action = $${params.length}`);
  }
  if (options.adminId) {
    params.push(options.adminId);
    clauses.push(`a.admin_id = $${params.length}`);
  }
  if (options.search) {
    params.push(`%${options.search}%`);
    clauses.push(
      `(a.action ILIKE $${params.length} OR a.target_id ILIKE $${params.length} OR COALESCE(ad.username, '') ILIKE $${params.length})`,
    );
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await query<{ count: string }>(
    `SELECT count(*) FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id ${where}`,
    params,
  );
  const rows = await query<{
    id: string;
    admin_id: string | null;
    username: string | null;
    actor: string;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT a.id, a.admin_id, ad.username, a.actor, a.action, a.target_type, a.target_id, a.metadata, a.created_at
     FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id
     ${where}
     ORDER BY a.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );
  return {
    entries: rows.rows.map((row) => ({
      id: row.id,
      adminId: row.admin_id,
      adminUsername: row.username,
      actor: row.actor,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      metadata: row.metadata ?? {},
      createdAt: row.created_at.toISOString(),
    })),
    total: Number(count.rows[0].count),
    page,
    pageSize,
  };
}

import { query, withTransaction } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { recordAudit } from "@/lib/services/audit";

export type ClearResource =
  | "uploads"
  | "files"
  | "collections"
  | "downloads"
  | "deletion_jobs"
  | "cleanup_runs"
  | "audit"
  | "contact";

export type ClearScope = "selected" | "filtered" | "all";

export interface ClearFilters {
  q?: string;
  status?: string;
  mode?: string;
  kind?: string;
  includeDeleted?: boolean | "1" | "0";
  action?: string;
  adminId?: string;
}

export interface ClearRequest {
  scope: ClearScope;
  ids?: string[];
  filters?: ClearFilters;
  confirmation?: string;
}

export interface ClearCounts {
  total: number;
  eligible: number;
  protected: number;
}

export interface ClearSummary {
  resource: ClearResource;
  scope: ClearScope;
  cleared: number;
  skipped: number;
  hasMore: boolean;
  reasons: Record<string, number>;
}

const BATCH_SIZE = 500;
const MAX_BATCHES = 20;
const AUDIT_RETENTION_DAYS = 90;

const UPLOAD_ELIGIBLE = `s.status IN ('expired', 'deleted')
  AND NOT EXISTS (
    SELECT 1 FROM files f WHERE f.upload_session_id = s.id AND f.status <> 'deleted'
  )
  AND NOT EXISTS (
    SELECT 1 FROM deletion_jobs j
    WHERE j.status IN ('pending', 'processing', 'failed')
      AND (j.upload_session_id = s.id OR j.file_id IN (
        SELECT id FROM files WHERE upload_session_id = s.id
      ))
  )
  AND NOT EXISTS (
    SELECT 1 FROM share_links sl
    WHERE sl.upload_session_id = s.id AND sl.status IN ('active', 'pending')
  )`;

const FILE_ELIGIBLE = `f.status = 'deleted'
  AND f.deleted_at IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM deletion_jobs j
    WHERE j.file_id = f.id AND j.status IN ('pending', 'processing', 'failed')
  )
  AND NOT EXISTS (
    SELECT 1 FROM share_links sl
    WHERE sl.file_id = f.id AND sl.status IN ('active', 'pending')
  )`;

const COLLECTION_ELIGIBLE = `(c.deleted_at IS NOT NULL OR s.status IN ('expired', 'deleted'))
  AND NOT EXISTS (
    SELECT 1 FROM files f WHERE f.collection_id = c.id AND f.status <> 'deleted'
  )
  AND NOT EXISTS (
    SELECT 1 FROM deletion_jobs j
    WHERE j.status IN ('pending', 'processing', 'failed')
      AND (j.upload_session_id = s.id OR j.file_id IN (
        SELECT id FROM files WHERE upload_session_id = s.id
      ))
  )
  AND NOT EXISTS (
    SELECT 1 FROM share_links sl
    WHERE sl.upload_session_id = s.id AND sl.status IN ('active', 'pending')
  )`;

const AUDIT_ELIGIBLE = `a.created_at < now() - interval '${AUDIT_RETENTION_DAYS} days'
  AND a.action NOT LIKE 'admin.%'
  AND a.action NOT LIKE 'audit.%'
  AND a.action NOT LIKE 'security.%'
  AND a.action NOT LIKE 'records.%'`;

function whereFrom(clauses: string[]): string {
  return clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
}

function whereWith(clauses: string[], condition: string): string {
  return clauses.length > 0
    ? `WHERE ${clauses.join(" AND ")} AND ${condition}`
    : `WHERE ${condition}`;
}

function increment(reasons: Record<string, number>, reason: string, amount = 1): void {
  reasons[reason] = (reasons[reason] ?? 0) + amount;
}

function normalized(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function includeDeleted(filters: ClearFilters): boolean {
  return filters.includeDeleted === true || filters.includeDeleted === "1";
}

function hasMeaningfulFilters(filters: ClearFilters | undefined): boolean {
  if (!filters) return false;
  return Boolean(
    filters.q?.trim() ||
      (filters.status && filters.status !== "all") ||
      (filters.mode && filters.mode !== "all") ||
      (filters.kind && filters.kind !== "all") ||
      includeDeleted(filters) ||
      filters.action?.trim() ||
      filters.adminId,
  );
}

function uploadClauses(filters: ClearFilters, params: unknown[]): string[] {
  const clauses: string[] = [];
  const search = normalized(filters.q);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(s.id::text ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }
  if (filters.status && filters.status !== "all") {
    params.push(filters.status);
    clauses.push(`s.status = $${params.length}`);
  }
  if (filters.mode && filters.mode !== "all") {
    params.push(filters.mode);
    clauses.push(`s.mode = $${params.length}`);
  }
  return clauses;
}

function fileKindClause(kind: string | undefined, params: unknown[]): string | null {
  if (!kind || kind === "all") return null;
  if (kind === "image") return "f.mime_type LIKE 'image/%'";
  if (kind === "video") return "f.mime_type LIKE 'video/%'";
  if (kind === "audio") return "f.mime_type LIKE 'audio/%'";
  if (kind === "pdf") return "f.mime_type = 'application/pdf'";
  if (kind === "archive") {
    return "(f.mime_type LIKE '%zip%' OR f.mime_type LIKE '%rar%' OR f.mime_type LIKE '%7z%' OR f.mime_type LIKE '%tar%' OR f.mime_type LIKE '%gzip%')";
  }
  if (kind === "document") {
    return "(f.mime_type LIKE '%word%' OR f.mime_type LIKE '%excel%' OR f.mime_type LIKE '%powerpoint%' OR f.mime_type LIKE '%opendocument%' OR f.mime_type LIKE 'text/%' OR f.mime_type LIKE '%rtf%')";
  }
  if (kind === "other") {
    return `NOT (f.mime_type LIKE 'image/%' OR f.mime_type LIKE 'video/%' OR f.mime_type LIKE 'audio/%'
      OR f.mime_type = 'application/pdf' OR f.mime_type LIKE '%zip%' OR f.mime_type LIKE '%rar%'
      OR f.mime_type LIKE '%7z%' OR f.mime_type LIKE '%tar%' OR f.mime_type LIKE '%gzip%'
      OR f.mime_type LIKE '%word%' OR f.mime_type LIKE '%excel%' OR f.mime_type LIKE '%powerpoint%'
      OR f.mime_type LIKE '%opendocument%' OR f.mime_type LIKE 'text/%' OR f.mime_type LIKE '%rtf%')`;
  }
  void params;
  return null;
}

function fileClauses(filters: ClearFilters, params: unknown[]): string[] {
  const clauses: string[] = [];
  const search = normalized(filters.q);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(f.original_name ILIKE $${params.length} OR f.id::text ILIKE $${params.length} OR s.id::text ILIKE $${params.length})`);
  }
  if (filters.status && filters.status !== "all") {
    if (filters.status === "active") {
      clauses.push("f.status = 'active' AND f.expires_at > now()");
    } else if (filters.status === "expired") {
      clauses.push("(f.status = 'expired' OR (f.status = 'active' AND f.expires_at <= now()))");
    } else {
      params.push(filters.status);
      clauses.push(`f.status = $${params.length}`);
    }
  }
  const mime = fileKindClause(filters.kind, params);
  if (mime) clauses.push(mime);
  return clauses;
}

function collectionClauses(filters: ClearFilters, params: unknown[]): string[] {
  const clauses: string[] = [];
  if (!includeDeleted(filters)) clauses.push("c.deleted_at IS NULL");
  const search = normalized(filters.q);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(c.name ILIKE $${params.length} OR c.id::text ILIKE $${params.length} OR s.id::text ILIKE $${params.length})`);
  }
  return clauses;
}

function downloadClauses(filters: ClearFilters, params: unknown[]): string[] {
  const clauses: string[] = [];
  const search = normalized(filters.q);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(f.original_name ILIKE $${params.length} OR e.id::text ILIKE $${params.length} OR e.upload_session_id::text ILIKE $${params.length})`);
  }
  if (filters.kind === "file" || filters.kind === "collection") {
    params.push(filters.kind);
    clauses.push(`e.kind = $${params.length}`);
  }
  return clauses;
}

function auditClauses(filters: ClearFilters, params: unknown[]): string[] {
  const clauses: string[] = [];
  const action = normalized(filters.action);
  if (action) {
    params.push(action);
    clauses.push(`a.action = $${params.length}`);
  }
  if (filters.adminId) {
    params.push(filters.adminId);
    clauses.push(`a.admin_id = $${params.length}`);
  }
  const search = normalized(filters.q);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(
      `(a.action ILIKE $${params.length} OR a.target_id ILIKE $${params.length} OR COALESCE(ad.username, '') ILIKE $${params.length})`,
    );
  }
  return clauses;
}

export async function getClearCounts(resource: ClearResource, filters: ClearFilters = {}): Promise<ClearCounts> {
  const params: unknown[] = [];

  if (resource === "uploads") {
    const clauses = uploadClauses(filters, params);
    const from = "upload_sessions s LEFT JOIN collections c ON c.upload_session_id = s.id";
    const total = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${whereFrom(clauses)}`, params);
    const eligible = await query<{ count: string }>(
      `SELECT count(*) FROM ${from} ${whereWith(clauses, UPLOAD_ELIGIBLE)}`,
      params,
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  if (resource === "files") {
    const clauses = fileClauses(filters, params);
    const from = "files f JOIN upload_sessions s ON s.id = f.upload_session_id";
    const total = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${whereFrom(clauses)}`, params);
    const eligible = await query<{ count: string }>(
      `SELECT count(*) FROM ${from} ${whereWith(clauses, FILE_ELIGIBLE)}`,
      params,
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  if (resource === "collections") {
    const clauses = collectionClauses(filters, params);
    const from = "collections c JOIN upload_sessions s ON s.id = c.upload_session_id";
    const total = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${whereFrom(clauses)}`, params);
    const eligible = await query<{ count: string }>(
      `SELECT count(*) FROM ${from} ${whereWith(clauses, COLLECTION_ELIGIBLE)}`,
      params,
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  if (resource === "downloads") {
    const clauses = downloadClauses(filters, params);
    const from = `download_events e
      LEFT JOIN files f ON f.id = e.file_id
      LEFT JOIN upload_sessions s ON s.id = e.upload_session_id`;
    const total = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${whereFrom(clauses)}`, params);
    const totalCount = Number(total.rows[0].count);
    return { total: totalCount, eligible: totalCount, protected: 0 };
  }

  if (resource === "deletion_jobs") {
    const total = await query<{ count: string }>("SELECT count(*) FROM deletion_jobs");
    const eligible = await query<{ count: string }>(
      "SELECT count(*) FROM deletion_jobs WHERE status = 'completed'",
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  if (resource === "cleanup_runs") {
    const total = await query<{ count: string }>("SELECT count(*) FROM cleanup_runs");
    const eligible = await query<{ count: string }>(
      "SELECT count(*) FROM cleanup_runs WHERE status IN ('completed', 'partial', 'failed') AND finished_at IS NOT NULL",
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  if (resource === "audit") {
    const clauses = auditClauses(filters, params);
    const from = "audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id";
    const total = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${whereFrom(clauses)}`, params);
    const eligible = await query<{ count: string }>(
      `SELECT count(*) FROM ${from} ${whereWith(clauses, AUDIT_ELIGIBLE)}`,
      params,
    );
    const totalCount = Number(total.rows[0].count);
    const eligibleCount = Number(eligible.rows[0].count);
    return { total: totalCount, eligible: eligibleCount, protected: totalCount - eligibleCount };
  }

  const total = await query<{ count: string }>("SELECT count(*) FROM contact_messages");
  const totalCount = Number(total.rows[0].count);
  return { total: totalCount, eligible: totalCount, protected: 0 };
}

async function clearUploadSession(
  sessionId: string,
): Promise<{ cleared: boolean; reason?: string }> {
  return withTransaction(async (client) => {
    const result = await client.query<{
      status: string;
      live_files: boolean;
      unresolved_jobs: boolean;
      live_links: boolean;
    }>(
      `SELECT s.status,
         EXISTS (
           SELECT 1 FROM files f WHERE f.upload_session_id = s.id AND f.status <> 'deleted'
         ) AS live_files,
         EXISTS (
           SELECT 1 FROM deletion_jobs j
           WHERE j.status IN ('pending', 'processing', 'failed')
             AND (j.upload_session_id = s.id OR j.file_id IN (
               SELECT id FROM files WHERE upload_session_id = s.id
             ))
         ) AS unresolved_jobs,
         EXISTS (
           SELECT 1 FROM share_links sl
           WHERE sl.upload_session_id = s.id AND sl.status IN ('active', 'pending')
         ) AS live_links
       FROM upload_sessions s WHERE s.id = $1 FOR UPDATE`,
      [sessionId],
    );
    const row = result.rows[0];
    if (!row) return { cleared: false, reason: "not_found" };
    if (row.status !== "expired" && row.status !== "deleted") {
      return { cleared: false, reason: "active_upload" };
    }
    if (row.live_files) return { cleared: false, reason: "files_retained" };
    if (row.unresolved_jobs) return { cleared: false, reason: "unresolved_deletion_jobs" };
    if (row.live_links) return { cleared: false, reason: "live_share_links" };

    await client.query(
      `DELETE FROM download_events
       WHERE upload_session_id = $1
          OR file_id IN (SELECT id FROM files WHERE upload_session_id = $1)
          OR share_link_id IN (SELECT id FROM share_links WHERE upload_session_id = $1)`,
      [sessionId],
    );
    await client.query(
      `DELETE FROM deletion_jobs
       WHERE status = 'completed'
         AND (upload_session_id = $1 OR file_id IN (
           SELECT id FROM files WHERE upload_session_id = $1
         ))`,
      [sessionId],
    );
    await client.query("DELETE FROM management_tokens WHERE upload_session_id = $1", [sessionId]);
    await client.query("DELETE FROM share_links WHERE upload_session_id = $1", [sessionId]);
    await client.query("DELETE FROM files WHERE upload_session_id = $1", [sessionId]);
    await client.query("DELETE FROM collections WHERE upload_session_id = $1", [sessionId]);
    await client.query("DELETE FROM upload_sessions WHERE id = $1", [sessionId]);
    return { cleared: true };
  });
}

async function clearFileRecords(
  ids: string[],
): Promise<{ cleared: number; reasons: Record<string, number> }> {
  return withTransaction(async (client) => {
    const rows = await client.query<{
      id: string;
      status: string;
      deleted_at: Date | null;
      unresolved_jobs: boolean;
      live_links: boolean;
    }>(
      `SELECT f.id, f.status, f.deleted_at,
         EXISTS (
           SELECT 1 FROM deletion_jobs j
           WHERE j.file_id = f.id AND j.status IN ('pending', 'processing', 'failed')
         ) AS unresolved_jobs,
         EXISTS (
           SELECT 1 FROM share_links sl
           WHERE sl.file_id = f.id AND sl.status IN ('active', 'pending')
         ) AS live_links
       FROM files f WHERE f.id = ANY($1::uuid[]) FOR UPDATE`,
      [ids],
    );
    const reasons: Record<string, number> = {};
    const eligible: string[] = [];
    for (const row of rows.rows) {
      if (row.unresolved_jobs) increment(reasons, "unresolved_deletion_jobs");
      else if (row.status !== "deleted") increment(reasons, "not_deleted");
      else if (!row.deleted_at) increment(reasons, "deletion_unconfirmed");
      else if (row.live_links) increment(reasons, "live_share_links");
      else eligible.push(row.id);
    }
    const missing = ids.length - rows.rows.length;
    if (missing > 0) increment(reasons, "not_found", missing);
    if (eligible.length === 0) return { cleared: 0, reasons };
    const deleted = await client.query(
      "DELETE FROM files WHERE id = ANY($1::uuid[]) RETURNING id",
      [eligible],
    );
    return { cleared: deleted.rowCount ?? 0, reasons };
  });
}

async function clearCollectionRecords(
  ids: string[],
): Promise<{ cleared: number; reasons: Record<string, number> }> {
  return withTransaction(async (client) => {
    const rows = await client.query<{
      id: string;
      deleted_at: Date | null;
      session_status: string;
      live_files: boolean;
      unresolved_jobs: boolean;
      live_links: boolean;
    }>(
      `SELECT c.id, c.deleted_at, s.status AS session_status,
         EXISTS (
           SELECT 1 FROM files f WHERE f.collection_id = c.id AND f.status <> 'deleted'
         ) AS live_files,
         EXISTS (
           SELECT 1 FROM deletion_jobs j
           WHERE j.status IN ('pending', 'processing', 'failed')
             AND (j.upload_session_id = s.id OR j.file_id IN (
               SELECT id FROM files WHERE upload_session_id = s.id
             ))
         ) AS unresolved_jobs,
         EXISTS (
           SELECT 1 FROM share_links sl
           WHERE sl.upload_session_id = s.id AND sl.status IN ('active', 'pending')
         ) AS live_links
       FROM collections c JOIN upload_sessions s ON s.id = c.upload_session_id
       WHERE c.id = ANY($1::uuid[]) FOR UPDATE`,
      [ids],
    );
    const reasons: Record<string, number> = {};
    const eligible: string[] = [];
    for (const row of rows.rows) {
      if (!row.deleted_at && row.session_status !== "expired" && row.session_status !== "deleted") {
        increment(reasons, "active_upload");
      } else if (row.live_files) increment(reasons, "files_retained");
      else if (row.unresolved_jobs) increment(reasons, "unresolved_deletion_jobs");
      else if (row.live_links) increment(reasons, "live_share_links");
      else eligible.push(row.id);
    }
    const missing = ids.length - rows.rows.length;
    if (missing > 0) increment(reasons, "not_found", missing);
    if (eligible.length === 0) return { cleared: 0, reasons };
    const deleted = await client.query(
      "DELETE FROM collections WHERE id = ANY($1::uuid[]) RETURNING id",
      [eligible],
    );
    return { cleared: deleted.rowCount ?? 0, reasons };
  });
}

async function clearUploads(request: ClearRequest): Promise<ClearSummary> {
  const filters = request.filters ?? {};
  const reasons: Record<string, number> = {};
  let cleared = 0;
  let raceSkips = 0;

  if (request.scope === "selected") {
    for (const id of request.ids ?? []) {
      const outcome = await clearUploadSession(id);
      if (outcome.cleared) cleared += 1;
      else {
        raceSkips += 1;
        increment(reasons, outcome.reason ?? "not_eligible");
      }
    }
    return {
      resource: "uploads",
      scope: request.scope,
      cleared,
      skipped: raceSkips,
      hasMore: false,
      reasons,
    };
  }

  const params: unknown[] = [];
  const clauses = uploadClauses(filters, params);
  const where = whereWith(clauses, UPLOAD_ELIGIBLE);
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await query<{ id: string }>(
      `SELECT s.id FROM upload_sessions s
       LEFT JOIN collections c ON c.upload_session_id = s.id
       ${where}
       ORDER BY s.created_at ASC
       LIMIT $${params.length + 1}`,
      [...params, BATCH_SIZE],
    );
    if (rows.rows.length === 0) break;
    for (const row of rows.rows) {
      const outcome = await clearUploadSession(row.id);
      if (outcome.cleared) cleared += 1;
      else {
        raceSkips += 1;
        increment(reasons, outcome.reason ?? "not_eligible");
      }
    }
    if (rows.rows.length < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("uploads", filters);
  if (counts.protected > 0) increment(reasons, "protected_records", counts.protected);
  return {
    resource: "uploads",
    scope: request.scope,
    cleared,
    skipped: counts.protected + raceSkips,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearFiles(request: ClearRequest): Promise<ClearSummary> {
  const filters = request.filters ?? {};
  const reasons: Record<string, number> = {};
  let cleared = 0;
  let raceSkips = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const outcome = await clearFileRecords(ids);
    cleared = outcome.cleared;
    for (const [reason, count] of Object.entries(outcome.reasons)) increment(reasons, reason, count);
    return {
      resource: "files",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  const params: unknown[] = [];
  const clauses = fileClauses(filters, params);
  const where = whereWith(clauses, FILE_ELIGIBLE);
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await query<{ id: string }>(
      `SELECT f.id FROM files f JOIN upload_sessions s ON s.id = f.upload_session_id
       ${where}
       ORDER BY f.created_at ASC
       LIMIT $${params.length + 1}`,
      [...params, BATCH_SIZE],
    );
    if (rows.rows.length === 0) break;
    const outcome = await clearFileRecords(rows.rows.map((row) => row.id));
    cleared += outcome.cleared;
    raceSkips += rows.rows.length - outcome.cleared;
    for (const [reason, count] of Object.entries(outcome.reasons)) increment(reasons, reason, count);
    if (rows.rows.length < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("files", filters);
  if (counts.protected > 0) increment(reasons, "protected_records", counts.protected);
  return {
    resource: "files",
    scope: request.scope,
    cleared,
    skipped: counts.protected + raceSkips,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearCollections(request: ClearRequest): Promise<ClearSummary> {
  const filters = request.filters ?? {};
  const reasons: Record<string, number> = {};
  let cleared = 0;
  let raceSkips = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const outcome = await clearCollectionRecords(ids);
    cleared = outcome.cleared;
    for (const [reason, count] of Object.entries(outcome.reasons)) increment(reasons, reason, count);
    return {
      resource: "collections",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  const params: unknown[] = [];
  const clauses = collectionClauses(filters, params);
  const where = whereWith(clauses, COLLECTION_ELIGIBLE);
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await query<{ id: string }>(
      `SELECT c.id FROM collections c JOIN upload_sessions s ON s.id = c.upload_session_id
       ${where}
       ORDER BY c.created_at ASC
       LIMIT $${params.length + 1}`,
      [...params, BATCH_SIZE],
    );
    if (rows.rows.length === 0) break;
    const outcome = await clearCollectionRecords(rows.rows.map((row) => row.id));
    cleared += outcome.cleared;
    raceSkips += rows.rows.length - outcome.cleared;
    for (const [reason, count] of Object.entries(outcome.reasons)) increment(reasons, reason, count);
    if (rows.rows.length < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("collections", filters);
  if (counts.protected > 0) increment(reasons, "protected_records", counts.protected);
  return {
    resource: "collections",
    scope: request.scope,
    cleared,
    skipped: counts.protected + raceSkips,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearDownloads(request: ClearRequest): Promise<ClearSummary> {
  const filters = request.filters ?? {};
  const reasons: Record<string, number> = {};
  let cleared = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    if (ids.length > 0) {
      const deleted = await query(
        "DELETE FROM download_events WHERE id = ANY($1::uuid[]) RETURNING id",
        [ids],
      );
      cleared = deleted.rowCount ?? 0;
    }
    if (ids.length - cleared > 0) increment(reasons, "not_found", ids.length - cleared);
    return {
      resource: "downloads",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  const params: unknown[] = [];
  const clauses = downloadClauses(filters, params);
  const where = whereFrom(clauses);
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await query<{ id: string }>(
      `SELECT e.id FROM download_events e
       LEFT JOIN files f ON f.id = e.file_id
       LEFT JOIN upload_sessions s ON s.id = e.upload_session_id
       ${where}
       ORDER BY e.created_at ASC
       LIMIT $${params.length + 1}`,
      [...params, BATCH_SIZE],
    );
    if (rows.rows.length === 0) break;
    const deleted = await query(
      "DELETE FROM download_events WHERE id = ANY($1::uuid[]) RETURNING id",
      [rows.rows.map((row) => row.id)],
    );
    cleared += deleted.rowCount ?? 0;
    if (rows.rows.length < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("downloads", filters);
  return {
    resource: "downloads",
    scope: request.scope,
    cleared,
    skipped: 0,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearDeletionJobs(request: ClearRequest): Promise<ClearSummary> {
  const reasons: Record<string, number> = {};
  let cleared = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const deleted = await query(
      "DELETE FROM deletion_jobs WHERE id = ANY($1::uuid[]) AND status = 'completed' RETURNING id",
      [ids],
    );
    cleared = deleted.rowCount ?? 0;
    if (ids.length - cleared > 0) increment(reasons, "protected_deletion_jobs", ids.length - cleared);
    return {
      resource: "deletion_jobs",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const deleted = await query(
      `DELETE FROM deletion_jobs WHERE id IN (
         SELECT id FROM deletion_jobs WHERE status = 'completed' ORDER BY created_at ASC LIMIT $1
       ) RETURNING id`,
      [BATCH_SIZE],
    );
    const count = deleted.rowCount ?? 0;
    cleared += count;
    if (count < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("deletion_jobs");
  if (counts.protected > 0) increment(reasons, "protected_deletion_jobs", counts.protected);
  return {
    resource: "deletion_jobs",
    scope: request.scope,
    cleared,
    skipped: counts.protected,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearCleanupRuns(request: ClearRequest): Promise<ClearSummary> {
  const reasons: Record<string, number> = {};
  let cleared = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const deleted = await query(
      `DELETE FROM cleanup_runs
       WHERE id = ANY($1::uuid[])
         AND status IN ('completed', 'partial', 'failed')
         AND finished_at IS NOT NULL
       RETURNING id`,
      [ids],
    );
    cleared = deleted.rowCount ?? 0;
    if (ids.length - cleared > 0) increment(reasons, "running_cleanup_runs", ids.length - cleared);
    return {
      resource: "cleanup_runs",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const deleted = await query(
      `DELETE FROM cleanup_runs WHERE id IN (
         SELECT id FROM cleanup_runs
         WHERE status IN ('completed', 'partial', 'failed') AND finished_at IS NOT NULL
         ORDER BY started_at ASC LIMIT $1
       ) RETURNING id`,
      [BATCH_SIZE],
    );
    const count = deleted.rowCount ?? 0;
    cleared += count;
    if (count < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("cleanup_runs");
  if (counts.protected > 0) increment(reasons, "running_cleanup_runs", counts.protected);
  return {
    resource: "cleanup_runs",
    scope: request.scope,
    cleared,
    skipped: counts.protected,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearAudit(request: ClearRequest): Promise<ClearSummary> {
  const filters = request.filters ?? {};
  const reasons: Record<string, number> = {};
  let cleared = 0;

  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const deleted = await query(
      `DELETE FROM audit_logs
       WHERE id = ANY($1::uuid[])
         AND created_at < now() - interval '${AUDIT_RETENTION_DAYS} days'
         AND action NOT LIKE 'admin.%'
         AND action NOT LIKE 'audit.%'
         AND action NOT LIKE 'security.%'
         AND action NOT LIKE 'records.%'
       RETURNING id`,
      [ids],
    );
    cleared = deleted.rowCount ?? 0;
    if (ids.length - cleared > 0) increment(reasons, "retained_or_security_audit", ids.length - cleared);
    return {
      resource: "audit",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons,
    };
  }

  const params: unknown[] = [];
  const clauses = auditClauses(filters, params);
  const where = whereWith(clauses, AUDIT_ELIGIBLE);
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const rows = await query<{ id: string }>(
      `SELECT a.id FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id
       ${where}
       ORDER BY a.created_at ASC
       LIMIT $${params.length + 1}`,
      [...params, BATCH_SIZE],
    );
    if (rows.rows.length === 0) break;
    const deleted = await query(
      "DELETE FROM audit_logs WHERE id = ANY($1::uuid[]) RETURNING id",
      [rows.rows.map((row) => row.id)],
    );
    cleared += deleted.rowCount ?? 0;
    if (rows.rows.length < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("audit", filters);
  if (counts.protected > 0) increment(reasons, "retained_or_security_audit", counts.protected);
  return {
    resource: "audit",
    scope: request.scope,
    cleared,
    skipped: counts.protected,
    hasMore: counts.eligible > 0,
    reasons,
  };
}

async function clearContact(request: ClearRequest): Promise<ClearSummary> {
  let cleared = 0;
  if (request.scope === "selected") {
    const ids = request.ids ?? [];
    const deleted = await query(
      "DELETE FROM contact_messages WHERE id = ANY($1::uuid[]) RETURNING id",
      [ids],
    );
    cleared = deleted.rowCount ?? 0;
    return {
      resource: "contact",
      scope: request.scope,
      cleared,
      skipped: ids.length - cleared,
      hasMore: false,
      reasons: ids.length - cleared > 0 ? { not_found: ids.length - cleared } : {},
    };
  }

  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const deleted = await query(
      `DELETE FROM contact_messages WHERE id IN (
         SELECT id FROM contact_messages ORDER BY created_at ASC LIMIT $1
       ) RETURNING id`,
      [BATCH_SIZE],
    );
    const count = deleted.rowCount ?? 0;
    cleared += count;
    if (count < BATCH_SIZE) break;
  }

  const counts = await getClearCounts("contact");
  return {
    resource: "contact",
    scope: request.scope,
    cleared,
    skipped: 0,
    hasMore: counts.eligible > 0,
    reasons: {},
  };
}

export async function clearRecords(
  resource: ClearResource,
  request: ClearRequest,
  adminId: string,
  ipHash: string | null,
): Promise<ClearSummary> {
  if (request.scope === "selected" && (!request.ids || request.ids.length === 0)) {
    throw Errors.badRequest("Select at least one record.");
  }
  const requiresConfirmation =
    request.scope === "all" || (request.scope === "filtered" && !hasMeaningfulFilters(request.filters));
  if (requiresConfirmation && request.confirmation !== "CLEAR RECORDS") {
    throw Errors.badRequest('Type "CLEAR RECORDS" to confirm clearing all eligible records.');
  }

  let summary: ClearSummary;
  switch (resource) {
    case "uploads":
      summary = await clearUploads(request);
      break;
    case "files":
      summary = await clearFiles(request);
      break;
    case "collections":
      summary = await clearCollections(request);
      break;
    case "downloads":
      summary = await clearDownloads(request);
      break;
    case "deletion_jobs":
      summary = await clearDeletionJobs(request);
      break;
    case "cleanup_runs":
      summary = await clearCleanupRuns(request);
      break;
    case "audit":
      summary = await clearAudit(request);
      break;
    case "contact":
      summary = await clearContact(request);
      break;
  }

  await recordAudit({
    adminId,
    action: "records.cleared",
    targetType: resource,
    metadata: {
      scope: summary.scope,
      cleared: summary.cleared,
      skipped: summary.skipped,
      hasMore: summary.hasMore,
      reasons: summary.reasons,
    },
    ipHash,
  });

  return summary;
}

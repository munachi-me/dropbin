import { query } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { deleteFilesByIds, markSessionDeleted } from "@/lib/services/deletion";
import { shareLinkUrl } from "@/lib/services/uploads";
import { recordAudit } from "@/lib/services/audit";

export type FileStatusFilter =
  | "all"
  | "active"
  | "expired"
  | "deleted"
  | "deletion_failed"
  | "pending"
  | "deleting";

export type FileKindFilter = "all" | "image" | "video" | "audio" | "pdf" | "archive" | "document" | "other";

export interface AdminFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  displayStatus: string;
  downloadCount: number;
  expiresAt: string;
  createdAt: string;
  deletedAt: string | null;
  deletionError: string | null;
  sessionId: string;
  sessionMode: string;
  collectionId: string | null;
  collectionName: string | null;
  fileLinkUrl: string | null;
  collectionLinkUrl: string | null;
  deletionJobStatus: string | null;
}

interface AdminFileRow {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: string;
  status: string;
  display_status: string;
  download_count: string;
  expires_at: Date;
  created_at: Date;
  deleted_at: Date | null;
  deletion_error: string | null;
  session_id: string;
  session_mode: string;
  collection_id: string | null;
  collection_name: string | null;
  file_token: string | null;
  collection_token: string | null;
  deletion_job_status: string | null;
}

function mapFile(row: AdminFileRow): AdminFile {
  return {
    id: row.id,
    name: row.original_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    displayStatus: row.display_status,
    downloadCount: Number(row.download_count),
    expiresAt: row.expires_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    deletedAt: row.deleted_at?.toISOString() ?? null,
    deletionError: row.deletion_error,
    sessionId: row.session_id,
    sessionMode: row.session_mode,
    collectionId: row.collection_id,
    collectionName: row.collection_name,
    fileLinkUrl: row.file_token ? shareLinkUrl("file", row.file_token) : null,
    collectionLinkUrl: row.collection_token ? shareLinkUrl("collection", row.collection_token) : null,
    deletionJobStatus: row.deletion_job_status,
  };
}

function mimeClause(kind: FileKindFilter, add: (value: unknown) => string): string | null {
  switch (kind) {
    case "image":
      return "f.mime_type LIKE 'image/%'";
    case "video":
      return "f.mime_type LIKE 'video/%'";
    case "audio":
      return "f.mime_type LIKE 'audio/%'";
    case "pdf":
      return "f.mime_type = 'application/pdf'";
    case "archive":
      return "(f.mime_type LIKE '%zip%' OR f.mime_type LIKE '%rar%' OR f.mime_type LIKE '%7z%' OR f.mime_type LIKE '%tar%' OR f.mime_type LIKE '%gzip%')";
    case "document":
      return "(f.mime_type LIKE '%word%' OR f.mime_type LIKE '%excel%' OR f.mime_type LIKE '%powerpoint%' OR f.mime_type LIKE '%opendocument%' OR f.mime_type LIKE 'text/%' OR f.mime_type LIKE '%rtf%')";
    case "other":
      return `NOT (f.mime_type LIKE 'image/%' OR f.mime_type LIKE 'video/%' OR f.mime_type LIKE 'audio/%'
        OR f.mime_type = 'application/pdf' OR f.mime_type LIKE '%zip%' OR f.mime_type LIKE '%rar%'
        OR f.mime_type LIKE '%7z%' OR f.mime_type LIKE '%tar%' OR f.mime_type LIKE '%gzip%'
        OR f.mime_type LIKE '%word%' OR f.mime_type LIKE '%excel%' OR f.mime_type LIKE '%powerpoint%'
        OR f.mime_type LIKE '%opendocument%' OR f.mime_type LIKE 'text/%' OR f.mime_type LIKE '%rtf%')`;
    default:
      void add;
      return null;
  }
}

const FILE_SELECT = `SELECT f.id, f.original_name, f.mime_type, f.size_bytes, f.status,
  CASE WHEN f.status = 'active' AND f.expires_at <= now() THEN 'expired' ELSE f.status END AS display_status,
  f.download_count, f.expires_at, f.created_at, f.deleted_at, f.deletion_error,
  s.id AS session_id, s.mode AS session_mode,
  c.id AS collection_id, c.name AS collection_name,
  (SELECT token FROM share_links sl WHERE sl.file_id = f.id AND sl.kind = 'file' ORDER BY sl.created_at DESC LIMIT 1) AS file_token,
  (SELECT token FROM share_links sl WHERE sl.collection_id = f.collection_id AND sl.kind = 'collection' ORDER BY sl.created_at DESC LIMIT 1) AS collection_token,
  (SELECT status FROM deletion_jobs j WHERE j.file_id = f.id ORDER BY j.created_at DESC LIMIT 1) AS deletion_job_status
  FROM files f
  JOIN upload_sessions s ON s.id = f.upload_session_id
  LEFT JOIN collections c ON c.id = f.collection_id`;

export async function listFiles(options: {
  search?: string;
  status?: FileStatusFilter;
  kind?: FileKindFilter;
  sessionId?: string;
  collectionId?: string;
  sort?: "newest" | "oldest" | "largest" | "expiring";
  page?: number;
  pageSize?: number;
}): Promise<{ files: AdminFile[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize ?? 25));
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const clauses: string[] = [];

  if (options.search) {
    const token = add(`%${options.search}%`);
    clauses.push(`(f.original_name ILIKE ${token} OR f.id::text ILIKE ${token} OR s.id::text ILIKE ${token})`);
  }
  if (options.status && options.status !== "all") {
    if (options.status === "active") clauses.push("f.status = 'active' AND f.expires_at > now()");
    else if (options.status === "expired") clauses.push("(f.status = 'expired' OR (f.status = 'active' AND f.expires_at <= now()))");
    else clauses.push(`f.status = ${add(options.status)}`);
  }
  const mime = mimeClause(options.kind ?? "all", add);
  if (mime) clauses.push(mime);
  if (options.sessionId) clauses.push(`f.upload_session_id = ${add(options.sessionId)}`);
  if (options.collectionId) clauses.push(`f.collection_id = ${add(options.collectionId)}`);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const order =
    options.sort === "oldest"
      ? "f.created_at ASC"
      : options.sort === "largest"
        ? "f.size_bytes DESC"
        : options.sort === "expiring"
          ? "f.expires_at ASC"
          : "f.created_at DESC";

  const count = await query<{ count: string }>(
    `SELECT count(*) FROM files f JOIN upload_sessions s ON s.id = f.upload_session_id ${where}`,
    params,
  );
  const rows = await query<AdminFileRow>(
    `${FILE_SELECT} ${where} ORDER BY ${order} LIMIT ${add(pageSize)} OFFSET ${add((page - 1) * pageSize)}`,
    params,
  );
  return {
    files: rows.rows.map(mapFile),
    total: Number(count.rows[0].count),
    page,
    pageSize,
  };
}

export async function getFileDetail(fileId: string) {
  const file = await query<AdminFileRow>(`${FILE_SELECT} WHERE f.id = $1`, [fileId]);
  if (!file.rows[0]) throw Errors.notFound("File not found.");
  const row = file.rows[0];
  const links = await query<{
    id: string;
    kind: string;
    token: string;
    status: string;
    download_limit: number | null;
    download_count: number;
    expires_at: Date;
  }>(
    `SELECT id, kind, token, status, download_limit, download_count, expires_at
     FROM share_links WHERE file_id = $1 OR (collection_id = $2 AND kind = 'collection') ORDER BY created_at ASC`,
    [fileId, row.collection_id],
  );
  const jobs = await query<{
    id: string;
    reason: string;
    status: string;
    attempts: number;
    last_error: string | null;
    created_at: Date;
    completed_at: Date | null;
  }>(
    `SELECT id, reason, status, attempts, last_error, created_at, completed_at
     FROM deletion_jobs WHERE file_id = $1 ORDER BY created_at DESC`,
    [fileId],
  );
  const downloads = await query<{
    id: string;
    kind: string;
    bytes: string;
    created_at: Date;
  }>(
    `SELECT id, kind, bytes, created_at FROM download_events WHERE file_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [fileId],
  );
  const session = await query<{
    id: string;
    mode: string;
    status: string;
    created_at: Date;
    expires_at: Date;
    management_token_expires_at: Date;
    plan_name: string | null;
    ip_hash: string | null;
  }>(
    `SELECT s.id, s.mode, s.status, s.created_at, s.expires_at, s.management_token_expires_at, p.name AS plan_name, s.ip_hash
     FROM upload_sessions s LEFT JOIN plans p ON p.id = s.plan_id WHERE s.id = $1`,
    [row.session_id],
  );
  return {
    file: mapFile(row),
    links: links.rows.map((link) => ({
      id: link.id,
      kind: link.kind,
      url: shareLinkUrl(link.kind as "file" | "collection", link.token),
      status: link.status,
      downloadLimit: link.download_limit,
      downloadCount: link.download_count,
      expiresAt: link.expires_at.toISOString(),
    })),
    deletionJobs: jobs.rows.map((job) => ({
      id: job.id,
      reason: job.reason,
      status: job.status,
      attempts: job.attempts,
      lastError: job.last_error,
      createdAt: job.created_at.toISOString(),
      completedAt: job.completed_at?.toISOString() ?? null,
    })),
    downloads: downloads.rows.map((download) => ({
      id: download.id,
      kind: download.kind,
      bytes: Number(download.bytes),
      createdAt: download.created_at.toISOString(),
    })),
    session: session.rows[0]
      ? {
          id: session.rows[0].id,
          mode: session.rows[0].mode,
          status: session.rows[0].status,
          createdAt: session.rows[0].created_at.toISOString(),
          expiresAt: session.rows[0].expires_at.toISOString(),
          managementExpiresAt: session.rows[0].management_token_expires_at.toISOString(),
          planName: session.rows[0].plan_name,
          hasIp: Boolean(session.rows[0].ip_hash),
        }
      : null,
  };
}

export interface AdminCollection {
  id: string;
  name: string;
  sessionId: string;
  sessionStatus: string;
  planName: string | null;
  fileCount: number;
  totalBytes: number;
  expiresAt: string;
  createdAt: string;
  deletedAt: string | null;
  linkUrl: string | null;
  linkStatus: string | null;
  downloadCount: number;
  downloadLimit: number | null;
}

export async function listCollections(options: {
  search?: string;
  page?: number;
  pageSize?: number;
  includeDeleted?: boolean;
}): Promise<{ collections: AdminCollection[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize ?? 25));
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const clauses: string[] = [];
  if (!options.includeDeleted) clauses.push("c.deleted_at IS NULL");
  if (options.search) {
    const token = add(`%${options.search}%`);
    clauses.push(`(c.name ILIKE ${token} OR c.id::text ILIKE ${token} OR s.id::text ILIKE ${token})`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await query<{ count: string }>(
    `SELECT count(*) FROM collections c JOIN upload_sessions s ON s.id = c.upload_session_id ${where}`,
    params,
  );
  const rows = await query<{
    id: string;
    name: string;
    session_id: string;
    session_status: string;
    plan_name: string | null;
    file_count: number;
    total_bytes: string;
    expires_at: Date;
    created_at: Date;
    deleted_at: Date | null;
    token: string | null;
    link_status: string | null;
    download_count: number | null;
    download_limit: number | null;
  }>(
    `SELECT c.id, c.name, c.upload_session_id AS session_id, s.status AS session_status, p.name AS plan_name,
       c.file_count, c.total_bytes, s.expires_at, c.created_at, c.deleted_at,
       sl.token, sl.status AS link_status, sl.download_count, sl.download_limit
     FROM collections c
     JOIN upload_sessions s ON s.id = c.upload_session_id
     LEFT JOIN plans p ON p.id = s.plan_id
     LEFT JOIN share_links sl ON sl.collection_id = c.id AND sl.kind = 'collection'
     ${where}
     ORDER BY c.created_at DESC LIMIT ${add(pageSize)} OFFSET ${add((page - 1) * pageSize)}`,
    params,
  );
  return {
    collections: rows.rows.map((row) => ({
      id: row.id,
      name: row.name,
      sessionId: row.session_id,
      sessionStatus: row.session_status,
      planName: row.plan_name,
      fileCount: row.file_count,
      totalBytes: Number(row.total_bytes),
      expiresAt: row.expires_at.toISOString(),
      createdAt: row.created_at.toISOString(),
      deletedAt: row.deleted_at?.toISOString() ?? null,
      linkUrl: row.token ? shareLinkUrl("collection", row.token) : null,
      linkStatus: row.link_status,
      downloadCount: row.download_count ?? 0,
      downloadLimit: row.download_limit,
    })),
    total: Number(count.rows[0].count),
    page,
    pageSize,
  };
}

export async function getCollectionDetail(collectionId: string) {
  const collection = await query<{
    id: string;
    name: string;
    session_id: string;
    session_status: string;
    plan_name: string | null;
    expires_at: Date;
    created_at: Date;
    deleted_at: Date | null;
    management_token_expires_at: Date;
    password_hash: string | null;
    download_limit: number | null;
    max_files: number;
    max_total_size_bytes: string;
    total_bytes: string;
    file_count: number;
  }>(
    `SELECT c.id, c.name, c.upload_session_id AS session_id, s.status AS session_status, p.name AS plan_name,
       s.expires_at, c.created_at, c.deleted_at, s.management_token_expires_at, s.password_hash,
       s.download_limit, s.max_files, s.max_total_size_bytes, c.total_bytes, c.file_count
     FROM collections c
     JOIN upload_sessions s ON s.id = c.upload_session_id
     LEFT JOIN plans p ON p.id = s.plan_id
     WHERE c.id = $1`,
    [collectionId],
  );
  if (!collection.rows[0]) throw Errors.notFound("Collection not found.");
  const row = collection.rows[0];
  const files = await query<AdminFileRow>(`${FILE_SELECT} WHERE f.collection_id = $1 ORDER BY f.created_at ASC`, [
    collectionId,
  ]);
  const links = await query<{
    id: string;
    kind: string;
    token: string;
    status: string;
    download_limit: number | null;
    download_count: number;
    expires_at: Date;
  }>(
    `SELECT id, kind, token, status, download_limit, download_count, expires_at
     FROM share_links WHERE collection_id = $1 ORDER BY created_at ASC`,
    [collectionId],
  );
  return {
    collection: {
      id: row.id,
      name: row.name,
      sessionId: row.session_id,
      sessionStatus: row.session_status,
      planName: row.plan_name,
      expiresAt: row.expires_at.toISOString(),
      createdAt: row.created_at.toISOString(),
      deletedAt: row.deleted_at?.toISOString() ?? null,
      managementExpiresAt: row.management_token_expires_at.toISOString(),
      passwordProtected: Boolean(row.password_hash),
      downloadLimit: row.download_limit,
      maxFiles: row.max_files,
      maxTotalSizeBytes: Number(row.max_total_size_bytes),
      totalBytes: Number(row.total_bytes),
      fileCount: row.file_count,
    },
    files: files.rows.map(mapFile),
    links: links.rows.map((link) => ({
      id: link.id,
      kind: link.kind,
      url: shareLinkUrl(link.kind as "file" | "collection", link.token),
      status: link.status,
      downloadLimit: link.download_limit,
      downloadCount: link.download_count,
      expiresAt: link.expires_at.toISOString(),
    })),
  };
}

export async function listUploads(options: {
  search?: string;
  status?: string;
  mode?: string;
  page?: number;
  pageSize?: number;
}) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize ?? 25));
  const params: unknown[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const clauses: string[] = [];
  if (options.search) {
    const token = add(`%${options.search}%`);
    clauses.push(`(s.id::text ILIKE ${token} OR c.name ILIKE ${token})`);
  }
  if (options.status && options.status !== "all") clauses.push(`s.status = ${add(options.status)}`);
  if (options.mode && options.mode !== "all") clauses.push(`s.mode = ${add(options.mode)}`);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = await query<{ count: string }>(
    `SELECT count(*) FROM upload_sessions s LEFT JOIN collections c ON c.upload_session_id = s.id ${where}`,
    params,
  );
  const rows = await query<{
    id: string;
    mode: string;
    status: string;
    plan_name: string | null;
    collection_name: string | null;
    file_count: number;
    total_bytes: string;
    created_at: Date;
    completed_at: Date | null;
    expires_at: Date;
    management_token_expires_at: Date;
    password_hash: string | null;
    download_limit: number | null;
    link_count: string;
    download_count: string;
  }>(
    `SELECT s.id, s.mode, s.status, p.name AS plan_name, c.name AS collection_name,
       s.file_count, s.total_bytes, s.created_at, s.completed_at, s.expires_at,
       s.management_token_expires_at, s.password_hash, s.download_limit,
       (SELECT count(*) FROM share_links sl WHERE sl.upload_session_id = s.id) AS link_count,
       (SELECT COALESCE(sum(sl.download_count), 0) FROM share_links sl WHERE sl.upload_session_id = s.id) AS download_count
     FROM upload_sessions s
     LEFT JOIN plans p ON p.id = s.plan_id
     LEFT JOIN collections c ON c.upload_session_id = s.id
     ${where}
     ORDER BY s.created_at DESC LIMIT ${add(pageSize)} OFFSET ${add((page - 1) * pageSize)}`,
    params,
  );
  return {
    uploads: rows.rows.map((row) => ({
      id: row.id,
      mode: row.mode,
      status: row.status,
      planName: row.plan_name,
      collectionName: row.collection_name,
      fileCount: row.file_count,
      totalBytes: Number(row.total_bytes),
      createdAt: row.created_at.toISOString(),
      completedAt: row.completed_at?.toISOString() ?? null,
      expiresAt: row.expires_at.toISOString(),
      managementExpiresAt: row.management_token_expires_at.toISOString(),
      passwordProtected: Boolean(row.password_hash),
      downloadLimit: row.download_limit,
      linkCount: Number(row.link_count),
      downloadCount: Number(row.download_count),
    })),
    total: Number(count.rows[0].count),
    page,
    pageSize,
  };
}

export async function getUploadDetail(sessionId: string) {
  const session = await query<{
    id: string;
    mode: string;
    status: string;
    plan_name: string | null;
    collection_id: string | null;
    collection_name: string | null;
    file_count: number;
    total_bytes: string;
    max_files: number;
    max_file_size_bytes: string;
    max_total_size_bytes: string;
    created_at: Date;
    completed_at: Date | null;
    expires_at: Date;
    management_token_expires_at: Date;
    password_hash: string | null;
    download_limit: number | null;
    ip_hash: string | null;
    user_agent: string | null;
    download_count: string;
  }>(
    `SELECT s.id, s.mode, s.status, p.name AS plan_name, c.id AS collection_id, c.name AS collection_name,
       s.file_count, s.total_bytes, s.max_files, s.max_file_size_bytes, s.max_total_size_bytes,
       s.created_at, s.completed_at, s.expires_at, s.management_token_expires_at, s.password_hash,
       s.download_limit, s.ip_hash, s.user_agent,
       (SELECT COALESCE(sum(sl.download_count), 0) FROM share_links sl WHERE sl.upload_session_id = s.id) AS download_count
     FROM upload_sessions s
     LEFT JOIN plans p ON p.id = s.plan_id
     LEFT JOIN collections c ON c.upload_session_id = s.id
     WHERE s.id = $1`,
    [sessionId],
  );
  if (!session.rows[0]) throw Errors.notFound("Upload not found.");
  const row = session.rows[0];
  const files = await query<AdminFileRow>(`${FILE_SELECT} WHERE f.upload_session_id = $1 ORDER BY f.created_at ASC`, [
    sessionId,
  ]);
  const links = await query<{
    id: string;
    kind: string;
    token: string;
    status: string;
    download_limit: number | null;
    download_count: number;
    expires_at: Date;
  }>(
    `SELECT id, kind, token, status, download_limit, download_count, expires_at
     FROM share_links WHERE upload_session_id = $1 ORDER BY created_at ASC`,
    [sessionId],
  );
  return {
    upload: {
      id: row.id,
      mode: row.mode,
      status: row.status,
      planName: row.plan_name,
      collectionId: row.collection_id,
      collectionName: row.collection_name,
      fileCount: row.file_count,
      totalBytes: Number(row.total_bytes),
      maxFiles: row.max_files,
      maxFileSizeBytes: Number(row.max_file_size_bytes),
      maxTotalSizeBytes: Number(row.max_total_size_bytes),
      createdAt: row.created_at.toISOString(),
      completedAt: row.completed_at?.toISOString() ?? null,
      expiresAt: row.expires_at.toISOString(),
      managementExpiresAt: row.management_token_expires_at.toISOString(),
      passwordProtected: Boolean(row.password_hash),
      downloadLimit: row.download_limit,
      downloadCount: Number(row.download_count),
      hasIp: Boolean(row.ip_hash),
      userAgent: row.user_agent,
    },
    files: files.rows.map(mapFile),
    links: links.rows.map((link) => ({
      id: link.id,
      kind: link.kind,
      url: shareLinkUrl(link.kind as "file" | "collection", link.token),
      status: link.status,
      downloadLimit: link.download_limit,
      downloadCount: link.download_count,
      expiresAt: link.expires_at.toISOString(),
    })),
  };
}

export async function revokeShareLink(linkId: string, adminId: string, ipHash: string | null) {
  const result = await query<{ id: string; kind: string; upload_session_id: string }>(
    `UPDATE share_links SET status = 'revoked', revoked_at = now()
     WHERE id = $1 AND status <> 'revoked' RETURNING id, kind, upload_session_id`,
    [linkId],
  );
  if (!result.rows[0]) throw Errors.notFound("Share link not found or already revoked.");
  await recordAudit({
    adminId,
    action: "share_link.revoked",
    targetType: "share_link",
    targetId: linkId,
    metadata: { kind: result.rows[0].kind, uploadSessionId: result.rows[0].upload_session_id },
    ipHash,
  });
  return result.rows[0];
}

export async function adminDeleteFiles(
  fileIds: string[],
  adminId: string,
  ipHash: string | null,
): Promise<Array<{ fileId: string; name: string; status: string; error?: string }>> {
  const results = await deleteFilesByIds({ fileIds, reason: "admin_delete", adminId, ipHash });
  return results;
}

export async function adminDeleteCollection(collectionId: string, adminId: string, ipHash: string | null) {
  const result = await query<{ upload_session_id: string }>(
    "SELECT upload_session_id FROM collections WHERE id = $1",
    [collectionId],
  );
  if (!result.rows[0]) throw Errors.notFound("Collection not found.");
  const outcome = await markSessionDeleted(result.rows[0].upload_session_id, adminId, "collection_delete", ipHash);
  await recordAudit({
    adminId,
    action: "collection.deleted",
    targetType: "collection",
    targetId: collectionId,
    metadata: outcome,
    ipHash,
  });
  return outcome;
}

export async function adminDeleteUpload(sessionId: string, adminId: string, ipHash: string | null) {
  const exists = await query("SELECT 1 FROM upload_sessions WHERE id = $1", [sessionId]);
  if (!exists.rowCount) throw Errors.notFound("Upload not found.");
  const outcome = await markSessionDeleted(sessionId, adminId, "admin_delete", ipHash);
  await recordAudit({
    adminId,
    action: "upload.deleted",
    targetType: "upload_session",
    targetId: sessionId,
    metadata: outcome,
    ipHash,
  });
  return outcome;
}

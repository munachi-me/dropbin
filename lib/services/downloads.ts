import { query } from "@/lib/db";

export type DownloadKindFilter = "all" | "file" | "collection";

export interface AdminDownload {
  id: string;
  kind: string;
  bytes: number;
  createdAt: string;
  fileId: string | null;
  fileName: string | null;
  mimeType: string | null;
  uploadSessionId: string | null;
  shareLinkId: string | null;
}

function searchClause(search: string | undefined, params: unknown[]): string | null {
  if (!search) return null;
  params.push(`%${search}%`);
  return `(f.original_name ILIKE $${params.length} OR e.id::text ILIKE $${params.length}
    OR e.upload_session_id::text ILIKE $${params.length}
    OR e.share_link_id::text ILIKE $${params.length})`;
}

export async function listDownloads(options: {
  search?: string;
  kind?: DownloadKindFilter;
  page?: number;
  pageSize?: number;
}): Promise<{ downloads: AdminDownload[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, options.pageSize ?? 25));
  const params: unknown[] = [];
  const clauses: string[] = [];
  const search = searchClause(options.search?.trim() || undefined, params);
  if (search) clauses.push(search);
  if (options.kind && options.kind !== "all") {
    params.push(options.kind);
    clauses.push(`e.kind = $${params.length}`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const from = `download_events e
    LEFT JOIN files f ON f.id = e.file_id
    LEFT JOIN upload_sessions s ON s.id = e.upload_session_id`;

  const count = await query<{ count: string }>(`SELECT count(*) FROM ${from} ${where}`, params);
  const rows = await query<{
    id: string;
    kind: string;
    bytes: string;
    created_at: Date;
    file_id: string | null;
    original_name: string | null;
    mime_type: string | null;
    upload_session_id: string | null;
    share_link_id: string | null;
  }>(
    `SELECT e.id, e.kind, e.bytes, e.created_at, e.file_id, f.original_name, f.mime_type,
       e.upload_session_id, e.share_link_id
     FROM ${from}
     ${where}
     ORDER BY e.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (page - 1) * pageSize],
  );

  return {
    downloads: rows.rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      bytes: Number(row.bytes),
      createdAt: row.created_at.toISOString(),
      fileId: row.file_id,
      fileName: row.original_name,
      mimeType: row.mime_type,
      uploadSessionId: row.upload_session_id,
      shareLinkId: row.share_link_id,
    })),
    total: Number(count.rows[0].count),
    page,
    pageSize,
  };
}

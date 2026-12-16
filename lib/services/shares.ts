import type { Readable } from "node:stream";
import { query, withTransaction } from "@/lib/db";
import { ApiError, Errors } from "@/lib/errors";
import { verifyPassword } from "@/lib/crypto";
import { getStorage } from "@/lib/storage";
import { rateLimit } from "@/lib/rate-limit";
import { issueDownloadUnlock, verifyDownloadUnlock } from "@/lib/download-auth";
import type { PublicShareFile, PublicShareInfo, PublicShareReason } from "@/lib/types";

interface ShareRow {
  id: string;
  upload_session_id: string;
  file_id: string | null;
  collection_id: string | null;
  kind: "file" | "collection";
  token: string;
  status: "pending" | "active" | "revoked" | "expired";
  expires_at: Date;
  download_limit: number | null;
  download_count: number;
  session_status: string;
  session_expires_at: Date;
  session_deleted_at: Date | null;
  password_hash: string | null;
  mode: "individual" | "collection";
  file_name: string | null;
  file_size: string | number | null;
  file_mime: string | null;
  file_status: string | null;
  file_download_count: string | number | null;
  file_created_at: Date | null;
  file_expires_at: Date | null;
  collection_name: string | null;
  collection_deleted_at: Date | null;
  session_created_at: Date;
}

const SHARE_SELECT = `SELECT sl.id, sl.upload_session_id, sl.file_id, sl.collection_id, sl.kind, sl.token,
  sl.status, sl.expires_at, sl.download_limit, sl.download_count,
  s.status AS session_status, s.expires_at AS session_expires_at, s.deleted_at AS session_deleted_at,
  s.password_hash, s.mode, s.created_at AS session_created_at,
  f.original_name AS file_name, f.size_bytes AS file_size, f.mime_type AS file_mime,
  f.status AS file_status, f.download_count AS file_download_count,
  f.created_at AS file_created_at, f.expires_at AS file_expires_at,
  c.name AS collection_name, c.deleted_at AS collection_deleted_at
  FROM share_links sl
  JOIN upload_sessions s ON s.id = sl.upload_session_id
  LEFT JOIN files f ON f.id = sl.file_id
  LEFT JOIN collections c ON c.id = sl.collection_id`;

async function findShare(token: string): Promise<ShareRow | null> {
  const result = await query<ShareRow>(`${SHARE_SELECT} WHERE sl.token = $1`, [token]);
  return result.rows[0] ?? null;
}

function remainingFor(link: { download_limit: number | null; download_count: number }): number | null {
  return link.download_limit === null ? null : Math.max(0, link.download_limit - link.download_count);
}

function baseInfo(
  kind: "file" | "collection",
  token: string,
  overrides: Partial<PublicShareInfo>,
): PublicShareInfo {
  return {
    available: false,
    canDownload: false,
    locked: false,
    kind,
    token,
    files: [],
    totalBytes: 0,
    expiresAt: null,
    createdAt: null,
    hasPassword: false,
    downloadLimit: null,
    downloadCount: 0,
    remainingDownloads: null,
    mode: kind === "collection" ? "collection" : "individual",
    ...overrides,
  };
}

function unavailableInfo(kind: "file" | "collection", token: string, reason: PublicShareReason): PublicShareInfo {
  return baseInfo(kind, token, { reason });
}

function lockedInfo(share: ShareRow): PublicShareInfo {
  return baseInfo(share.kind, share.token, {
    available: true,
    locked: true,
    hasPassword: true,
    mode: share.mode,
  });
}

function reasonFor(share: ShareRow): PublicShareReason | null {
  if (share.expires_at.getTime() <= Date.now() || share.session_expires_at.getTime() <= Date.now()) {
    return "expired";
  }
  if (share.status === "expired" || share.session_status === "expired") return "expired";
  if (share.status === "revoked") return "revoked";
  if (share.session_status === "deleted" || share.session_deleted_at) return "deleted";
  if (share.status === "pending") return "empty";
  if (share.kind === "file") {
    if (share.file_status === "deleted" || !share.file_name) return "deleted";
    if (!share.file_expires_at || share.file_expires_at.getTime() <= Date.now()) return "expired";
  }
  if (share.kind === "collection") {
    if (!share.collection_name || share.collection_deleted_at) return "deleted";
  }
  if (share.download_limit !== null && share.download_count >= share.download_limit) {
    return "limit_reached";
  }
  return null;
}

async function markExpired(share: ShareRow): Promise<void> {
  if (share.status === "revoked") return;
  if (share.status !== "expired") {
    await query(
      "UPDATE share_links SET status = 'expired' WHERE id = $1 AND status IN ('active', 'pending') AND expires_at <= now()",
      [share.id],
    );
  }
}

async function loadPublicFiles(share: ShareRow): Promise<PublicShareFile[]> {
  if (share.kind === "file") {
    if (!share.file_id || !share.file_name || share.file_status !== "active") return [];
    if (!share.file_expires_at || share.file_expires_at.getTime() <= Date.now()) return [];
    return [
      {
        id: share.file_id,
        name: share.file_name,
        size: Number(share.file_size ?? 0),
        mimeType: share.file_mime ?? "application/octet-stream",
        downloadCount: Number(share.file_download_count ?? 0),
        createdAt: (share.file_created_at ?? share.session_created_at).toISOString(),
      },
    ];
  }

  if (!share.collection_id || !share.collection_name || share.collection_deleted_at) return [];
  const result = await query<{
    id: string;
    original_name: string;
    size_bytes: string | number;
    mime_type: string;
    download_count: string | number;
    created_at: Date;
  }>(
    `SELECT id, original_name, size_bytes, mime_type, download_count, created_at
     FROM files
     WHERE collection_id = $1 AND status = 'active' AND expires_at > now()
     ORDER BY created_at ASC`,
    [share.collection_id],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.original_name,
    size: Number(row.size_bytes),
    mimeType: row.mime_type,
    downloadCount: Number(row.download_count),
    createdAt: row.created_at.toISOString(),
  }));
}

/**
 * Public metadata. Protected resources return only a locked shell until the
 * caller has separately verified the password.
 */
export async function getPublicShareInfo(
  token: string,
  options: { unlockProtected?: boolean } = {},
): Promise<PublicShareInfo | null> {
  const share = await findShare(token);
  if (!share) return null;

  const reason = reasonFor(share);
  if (reason) {
    if (reason === "expired") await markExpired(share);
    if (reason === "limit_reached") {
      return baseInfo(share.kind, token, {
        reason,
        downloadLimit: share.download_limit,
        downloadCount: share.download_count,
        remainingDownloads: 0,
      });
    }
    return unavailableInfo(share.kind, token, reason);
  }

  if (share.password_hash && !options.unlockProtected) return lockedInfo(share);

  const files = await loadPublicFiles(share);
  if (files.length === 0) return unavailableInfo(share.kind, token, "empty");

  return {
    available: true,
    canDownload: true,
    locked: false,
    kind: share.kind,
    token: share.token,
    title: share.kind === "collection" ? share.collection_name ?? "Collection" : share.file_name ?? "File",
    collectionName: share.collection_name,
    files,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    expiresAt: share.expires_at.toISOString(),
    createdAt: share.session_created_at.toISOString(),
    hasPassword: Boolean(share.password_hash),
    downloadLimit: share.download_limit,
    downloadCount: share.download_count,
    remainingDownloads: remainingFor(share),
    mode: share.mode,
  };
}

export function missingPublicShareInfo(
  kind: "file" | "collection",
  token: string,
): PublicShareInfo {
  return unavailableInfo(kind, token, "missing");
}

export interface AuthorizedFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  stream: Readable;
}

export interface AuthorizedDownload {
  kind: "file" | "collection";
  isArchive: boolean;
  files: AuthorizedFile[];
  totalBytes: number;
  downloadCount: number;
  downloadLimit: number | null;
  remaining: number | null;
  expiresAt: Date;
  collectionName: string | null;
}

function reasonError(reason: PublicShareReason): ApiError {
  switch (reason) {
    case "expired":
      return new ApiError(410, "LINK_EXPIRED", "This link has expired.");
    case "revoked":
      return new ApiError(410, "LINK_REVOKED", "This link has been revoked.");
    case "limit_reached":
      return new ApiError(410, "DOWNLOAD_LIMIT_REACHED", "This link has reached its download limit.");
    case "deleted":
      return new ApiError(410, "LINK_DELETED", "This link is no longer available.");
    default:
      return new ApiError(410, "GONE", "This link is no longer available.");
  }
}

async function assertShareAvailable(share: ShareRow): Promise<void> {
  const reason = reasonFor(share);
  if (!reason) return;
  if (reason === "expired") await markExpired(share);
  throw reasonError(reason);
}

async function verifySharePassword(share: ShareRow, password: string | undefined, ipHash: string | null): Promise<void> {
  if (!share.password_hash) return;
  const key = `download_password:${share.id}:${ipHash ?? "unknown"}`;
  const limit = await rateLimit(key, 10, 10 * 60);
  if (!limit.ok) throw Errors.rateLimited("Too many password attempts. Try again in a few minutes.");
  if (!password) throw new ApiError(401, "PASSWORD_REQUIRED", "Enter the password to continue.");
  if (!(await verifyPassword(password, share.password_hash))) {
    throw new ApiError(401, "INVALID_PASSWORD", "Incorrect password.");
  }
}

export async function verifyShareAccess(input: {
  token: string;
  password?: string;
  ipHash: string | null;
}): Promise<void> {
  const share = await findShare(input.token);
  if (!share) throw Errors.linkNotFound();
  await assertShareAvailable(share);
  await verifySharePassword(share, input.password, input.ipHash);
  const info = await getPublicShareInfo(input.token, { unlockProtected: true });
  if (!info) throw Errors.linkNotFound();
  if (!info.available) throw reasonError(info.reason ?? "empty");
  if (info.files.length === 0) throw Errors.gone("There are no files available for download.");
}

export async function unlockShare(input: {
  token: string;
  password?: string;
  ipHash: string | null;
}): Promise<{ info: PublicShareInfo; unlockToken: string | null }> {
  const share = await findShare(input.token);
  if (!share) throw Errors.linkNotFound();
  await assertShareAvailable(share);
  await verifySharePassword(share, input.password, input.ipHash);
  const info = await getPublicShareInfo(input.token, { unlockProtected: true });
  if (!info) throw Errors.linkNotFound();
  if (!info.available) throw reasonError(info.reason ?? "empty");
  return {
    info,
    unlockToken: share.password_hash ? issueDownloadUnlock(share.id, share.kind) : null,
  };
}

async function loadFiles(
  share: ShareRow,
  fileId: string | undefined,
  all: boolean,
): Promise<Array<{ id: string; name: string; size: number; mime: string; key: string }>> {
  if (share.kind === "file") {
    if (fileId || all) throw Errors.badRequest("This link is for a single file.");
    if (!share.file_id || !share.file_name || share.file_status !== "active" || !share.file_expires_at) {
      throw Errors.gone("This file is no longer available.");
    }
    if (share.file_expires_at.getTime() <= Date.now()) throw reasonError("expired");
    return [
      {
        id: share.file_id,
        name: share.file_name,
        size: Number(share.file_size ?? 0),
        mime: share.file_mime ?? "application/octet-stream",
        key: await objectKeyForFile(share.file_id),
      },
    ];
  }

  if (!share.collection_id || !share.collection_name || share.collection_deleted_at) {
    throw Errors.gone("This collection is no longer available.");
  }
  const params: unknown[] = [share.collection_id];
  let clause = "collection_id = $1 AND status = 'active' AND expires_at > now()";
  if (fileId) {
    params.push(fileId);
    clause += " AND id = $2";
  }
  const result = await query<{
    id: string;
    original_name: string;
    size_bytes: string | number;
    mime_type: string;
    object_key: string;
  }>(
    `SELECT id, original_name, size_bytes, mime_type, object_key FROM files
     WHERE ${clause} ORDER BY created_at ASC`,
    params,
  );
  if (result.rows.length === 0) {
    throw Errors.gone(fileId ? "This file is no longer available." : "This collection has no available files.");
  }
  return result.rows.map((row) => ({
    id: row.id,
    name: row.original_name,
    size: Number(row.size_bytes),
    mime: row.mime_type,
    key: row.object_key,
  }));
}

async function objectKeyForFile(fileId: string): Promise<string> {
  const result = await query<{ object_key: string }>("SELECT object_key FROM files WHERE id = $1", [fileId]);
  if (!result.rows[0]) throw Errors.gone("This file is no longer available.");
  return result.rows[0].object_key;
}

export async function authorizeDownload(input: {
  token: string;
  unlockToken?: string;
  fileId?: string;
  all?: boolean;
  ipHash: string | null;
  userAgent: string | null;
}): Promise<AuthorizedDownload> {
  const share = await findShare(input.token);
  if (!share) throw Errors.linkNotFound();
  await assertShareAvailable(share);
  if (share.password_hash && !verifyDownloadUnlock(input.unlockToken, share.id, share.kind)) {
    throw new ApiError(401, "PASSWORD_REQUIRED", "Enter the password again to download this link.");
  }

  const fileRows = await loadFiles(share, input.fileId, Boolean(input.all));
  const storage = getStorage();
  const streams: AuthorizedFile[] = [];
  try {
    for (const file of fileRows) {
      try {
        const object = await storage.getObjectStream(file.key);
        streams.push({
          id: file.id,
          name: file.name,
          size: object.size || file.size,
          mimeType: file.mime,
          stream: object.stream,
        });
      } catch (error) {
        // A collection can still be downloaded when one object has already
        // disappeared from storage. A single-file link must fail clearly.
        if (share.kind === "collection" && error instanceof ApiError && error.code === "GONE") {
          console.error("[download] collection object missing", file.id);
          continue;
        }
        throw error;
      }
    }
  } catch (error) {
    for (const file of streams) file.stream.destroy();
    throw error;
  }
  if (streams.length === 0) throw Errors.gone("There are no files available for download.");

  let updated: { download_count: number; download_limit: number | null };
  try {
    updated = await withTransaction(async (client) => {
      const result = await client.query<{ download_count: number; download_limit: number | null }>(
        `UPDATE share_links SET download_count = download_count + 1
         WHERE id = $1 AND status = 'active' AND expires_at > now()
           AND (download_limit IS NULL OR download_count < download_limit)
         RETURNING download_count, download_limit`,
        [share.id],
      );
      if (!result.rows[0]) {
        const fresh = await client.query<{
          status: string;
          expires_at: Date;
          download_limit: number | null;
          download_count: number;
          session_status: string;
          session_expires_at: Date;
          session_deleted_at: Date | null;
        }>(
          `SELECT sl.status, sl.expires_at, sl.download_limit, sl.download_count,
             s.status AS session_status, s.expires_at AS session_expires_at, s.deleted_at AS session_deleted_at
           FROM share_links sl JOIN upload_sessions s ON s.id = sl.upload_session_id
           WHERE sl.id = $1`,
          [share.id],
        );
        const row = fresh.rows[0];
        if (!row) throw reasonError("deleted");
        if (
          row.status === "expired" ||
          row.session_status === "expired" ||
          row.expires_at.getTime() <= Date.now() ||
          row.session_expires_at.getTime() <= Date.now()
        ) {
          throw reasonError("expired");
        }
        if (row.status === "revoked") throw reasonError("revoked");
        if (row.session_status === "deleted" || row.session_deleted_at) throw reasonError("deleted");
        if (row.download_limit !== null && row.download_count >= row.download_limit) {
          throw reasonError("limit_reached");
        }
        throw reasonError("expired");
      }
      await client.query(
        "UPDATE files SET download_count = download_count + 1 WHERE id = ANY($1::uuid[])",
        [streams.map((file) => file.id)],
      );
      for (const file of streams) {
        await client.query(
          `INSERT INTO download_events (share_link_id, file_id, upload_session_id, kind, bytes, ip_hash, user_agent)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            share.id,
            file.id,
            share.upload_session_id,
            share.kind === "collection" ? "collection" : "file",
            file.size,
            input.ipHash,
            input.userAgent?.slice(0, 300) ?? null,
          ],
        );
      }
      return result.rows[0];
    });
  } catch (error) {
    for (const file of streams) file.stream.destroy();
    throw error;
  }

  const remaining = remainingFor(updated);
  return {
    kind: share.kind,
    isArchive: share.kind === "collection" && Boolean(input.all),
    files: streams,
    totalBytes: streams.reduce((sum, file) => sum + file.size, 0),
    downloadCount: updated.download_count,
    downloadLimit: updated.download_limit,
    remaining,
    expiresAt: share.expires_at,
    collectionName: share.collection_name,
  };
}

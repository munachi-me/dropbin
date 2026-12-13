import { query, withTransaction } from "@/lib/db";
import { ApiError, Errors } from "@/lib/errors";
import { newId, sha256 } from "@/lib/crypto";
import { buildObjectKey, getStorage, sanitizeFilename, verifyObjectMime } from "@/lib/storage";
import { validateAddition } from "@/lib/services/plans";
import { deleteFilesByIds } from "@/lib/services/deletion";
import { shareLinkUrl } from "@/lib/services/uploads";
import { recordAudit } from "@/lib/services/audit";
import { recordShareTombstone } from "@/lib/services/tombstones";
import type { FileMetadataInput } from "@/lib/validation";
import type { ManagedSession, UploadItem } from "@/lib/types";

interface ManagementRow {
  token_id: string;
  token_expires_at: Date;
  token_revoked_at: Date | null;
  session_id: string;
  session_status: "pending" | "active" | "expired" | "deleted";
  mode: "individual" | "collection";
  plan_id: string | null;
  plan_name: string | null;
  plan_slug: string | null;
  allowed_file_types: string[] | null;
  password_hash: string | null;
  expires_at: Date;
  download_limit: number | null;
  max_files: number;
  max_file_size_bytes: string | number;
  max_total_size_bytes: string | number;
  total_bytes: string | number;
  file_count: number;
  deleted_at: Date | null;
  created_at: Date;
}

async function resolveManagementToken(token: string): Promise<ManagementRow> {
  const result = await query<ManagementRow>(
    `SELECT mt.id AS token_id, mt.expires_at AS token_expires_at, mt.revoked_at AS token_revoked_at,
       s.id AS session_id, s.status AS session_status, s.mode, s.plan_id, p.name AS plan_name, p.slug AS plan_slug,
       p.allowed_file_types, s.password_hash, s.expires_at, s.download_limit, s.max_files, s.max_file_size_bytes,
       s.max_total_size_bytes, s.total_bytes, s.file_count, s.deleted_at, s.created_at
     FROM management_tokens mt
     JOIN upload_sessions s ON s.id = mt.upload_session_id
     LEFT JOIN plans p ON p.id = s.plan_id
     WHERE mt.token_hash = $1`,
    [sha256(token)],
  );
  const row = result.rows[0];
  if (!row) throw Errors.notFound("This management link is not valid.");
  if (row.token_revoked_at) {
    throw new ApiError(410, "MANAGEMENT_REVOKED", "This management link has been revoked.");
  }
  if (row.token_expires_at.getTime() <= Date.now()) {
    throw new ApiError(410, "MANAGEMENT_EXPIRED", "This management link has expired.");
  }
  if (row.session_status === "deleted" || row.deleted_at) {
    throw new ApiError(410, "UPLOAD_DELETED", "This upload has been deleted.");
  }
  if (row.session_status === "expired" || row.expires_at.getTime() <= Date.now()) {
    throw new ApiError(410, "UPLOAD_EXPIRED", "This upload has expired. Management access has ended.");
  }
  if (row.session_status === "pending") {
    throw Errors.conflict("This upload has not been completed yet.");
  }
  await query(
    "UPDATE management_tokens SET last_used_at = now() WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')",
    [row.token_id],
  );
  return row;
}

async function buildManagedSession(row: ManagementRow): Promise<ManagedSession> {
  const filesResult = await query<{
    id: string;
    original_name: string;
    size_bytes: string | number;
    mime_type: string;
    status: string;
    download_count: string | number;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, original_name, size_bytes, mime_type, status, download_count, created_at, expires_at
     FROM files
     WHERE upload_session_id = $1 AND status IN ('active', 'pending', 'expired', 'deletion_failed', 'deleting')
     ORDER BY created_at ASC`,
    [row.session_id],
  );
  const linksResult = await query<{
    id: string;
    kind: "file" | "collection";
    token: string;
    file_id: string | null;
    status: string;
    download_limit: number | null;
    download_count: number;
    expires_at: Date;
  }>(
    `SELECT id, kind, token, file_id, status, download_limit, download_count, expires_at
     FROM share_links WHERE upload_session_id = $1 ORDER BY created_at ASC`,
    [row.session_id],
  );
  const collectionResult = await query<{
    id: string;
    name: string;
    file_count: number;
    total_bytes: string | number;
    deleted_at: Date | null;
  }>(
    "SELECT id, name, file_count, total_bytes, deleted_at FROM collections WHERE upload_session_id = $1",
    [row.session_id],
  );
  const collectionRow = collectionResult.rows[0] ?? null;
  const publicLinkExpired = row.expires_at.getTime() <= Date.now() || row.session_status === "expired";
  const managementExpiresAt = new Date(Math.min(row.token_expires_at.getTime(), row.expires_at.getTime()));
  const managementExpired = managementExpiresAt.getTime() <= Date.now();
  const publicLinkStatus: ManagedSession["publicLinkStatus"] = linksResult.rows.some(
    (link) => link.status === "active",
  )
    ? "active"
    : linksResult.rows.length === 0
      ? "none"
      : linksResult.rows.every((link) => link.status === "revoked")
        ? "revoked"
        : "expired";
  const collectionLink = linksResult.rows.find((link) => link.kind === "collection");
  let addFilesBlockedReason: string | null = null;
  if (row.mode !== "collection") addFilesBlockedReason = "Only collections can receive additional files.";
  else if (!collectionRow || collectionRow.deleted_at) addFilesBlockedReason = "This collection is no longer available.";
  else if (publicLinkExpired) addFilesBlockedReason = "The original sharing period has ended.";
  else if (publicLinkStatus === "revoked") addFilesBlockedReason = "The public link has been revoked. Add files is disabled.";
  else if (!collectionLink || collectionLink.status !== "active") addFilesBlockedReason = "The public collection link is no longer active.";

  return {
    sessionId: row.session_id,
    mode: row.mode,
    status: row.session_status,
    collection: collectionRow
      ? {
          id: collectionRow.id,
          name: collectionRow.name,
          fileCount: collectionRow.file_count,
          totalBytes: Number(collectionRow.total_bytes),
        }
      : null,
    files: filesResult.rows.map((file) => ({
      id: file.id,
      name: file.original_name,
      size: Number(file.size_bytes),
      mimeType: file.mime_type,
      status: file.status,
      downloadCount: Number(file.download_count),
      createdAt: file.created_at.toISOString(),
      expiresAt: file.expires_at.toISOString(),
    })),
    shareLinks: linksResult.rows.map((link) => ({
      id: link.id,
      kind: link.kind,
      url: shareLinkUrl(link.kind, link.token),
      fileId: link.file_id,
      status: link.status,
      downloadLimit: link.download_limit,
      downloadCount: link.download_count,
      expiresAt: link.expires_at.toISOString(),
    })),
    createdAt: row.created_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    publicLinkExpired,
    publicLinkStatus,
    managementExpiresAt: managementExpiresAt.toISOString(),
    managementExpired,
    passwordProtected: Boolean(row.password_hash),
    downloadLimit: row.download_limit,
    maxFiles: row.max_files,
    maxFileSizeBytes: Number(row.max_file_size_bytes),
    maxTotalSizeBytes: Number(row.max_total_size_bytes),
    totalBytes: Number(row.total_bytes),
    fileCount: row.file_count,
    canAddFiles: addFilesBlockedReason === null,
    addFilesBlockedReason,
    plan: row.plan_name ? { name: row.plan_name, slug: row.plan_slug ?? "" } : null,
  };
}

export async function getManagedSession(token: string): Promise<ManagedSession> {
  return buildManagedSession(await resolveManagementToken(token));
}

export async function deleteManagedFiles(
  token: string,
  fileIds: string[],
  context: { ipHash: string | null },
): Promise<{ results: Array<{ fileId: string; name: string; status: string; error?: string }>; session: ManagedSession }> {
  const row = await resolveManagementToken(token);
  const files = await query<{ id: string; original_name: string }>(
    `SELECT id, original_name FROM files
     WHERE upload_session_id = $1 AND id = ANY($2::uuid[]) AND status <> 'deleted'`,
    [row.session_id, fileIds],
  );
  if (files.rows.length !== fileIds.length) {
    throw new ApiError(403, "FORBIDDEN", "One or more files do not belong to this upload.");
  }
  const results = await deleteFilesByIds({
    fileIds,
    reason: "guest_delete",
  });
  await recordAudit({
    actor: "guest",
    action: "guest.files_deleted",
    targetType: "upload_session",
    targetId: row.session_id,
    metadata: { files: results },
    ipHash: context.ipHash,
  });
  return { results, session: await buildManagedSession(await resolveManagementToken(token)) };
}

export async function abortAddedFiles(
  token: string,
  fileIds: string[],
  context: { ipHash: string | null },
): Promise<ManagedSession> {
  const row = await resolveManagementToken(token);
  const files = await query<{ id: string }>(
    `SELECT id FROM files
     WHERE upload_session_id = $1 AND status = 'pending' AND id = ANY($2::uuid[])`,
    [row.session_id, fileIds],
  );
  if (files.rows.length !== fileIds.length) {
    throw new ApiError(403, "FORBIDDEN", "One or more files do not belong to this upload.");
  }
  await deleteFilesByIds({ fileIds, reason: "aborted" });
  await recordAudit({
    actor: "guest",
    action: "guest.files_add_aborted",
    targetType: "upload_session",
    targetId: row.session_id,
    metadata: { fileIds },
    ipHash: context.ipHash,
  });
  return buildManagedSession(await resolveManagementToken(token));
}

export async function revokePublicSharing(
  token: string,
  context: { ipHash: string | null },
): Promise<{ revoked: number; session: ManagedSession }> {
  const row = await resolveManagementToken(token);
  const links = await query<{ token: string; kind: "file" | "collection"; expires_at: Date }>(
    `UPDATE share_links
     SET status = 'revoked', revoked_at = COALESCE(revoked_at, now())
     WHERE upload_session_id = $1 AND status IN ('active', 'pending')
     RETURNING token, kind, expires_at`,
    [row.session_id],
  );
  for (const link of links.rows) {
    await recordShareTombstone({
      token: link.token,
      kind: link.kind,
      state: "revoked",
      revokedAt: new Date(),
      expiredAt: link.expires_at,
    });
  }
  await recordAudit({
    actor: "guest",
    action: "guest.public_link_revoked",
    targetType: "upload_session",
    targetId: row.session_id,
    metadata: { links: links.rowCount ?? 0 },
    ipHash: context.ipHash,
  });
  return {
    revoked: links.rowCount ?? 0,
    session: await buildManagedSession(await resolveManagementToken(token)),
  };
}

export async function initAddFiles(
  token: string,
  files: FileMetadataInput[],
  context: { ipHash: string | null; userAgent: string | null },
): Promise<{ sessionId: string; collectionId: string; files: UploadItem[] }> {
  const row = await resolveManagementToken(token);
  const session = await buildManagedSession(row);
  if (!session.canAddFiles) throw new ApiError(403, "ADD_FILES_BLOCKED", session.addFilesBlockedReason ?? "Files cannot be added.");
  if (!session.collection) throw Errors.conflict("This upload has no collection.");
  await validateAddition(
    {
      max_files: row.max_files,
      max_file_size_bytes: row.max_file_size_bytes,
      max_total_size_bytes: row.max_total_size_bytes,
      file_count: row.file_count,
      total_bytes: row.total_bytes,
      allowed_file_types: row.allowed_file_types ?? [],
    },
    files,
  );

  const prepared = await withTransaction(async (client) => {
    const items: UploadItem[] = [];
    let allocatedBytes = 0;
    for (const metadata of files) {
      const fileId = newId();
      const objectKey = buildObjectKey(row.session_id, fileId, metadata.name);
      await client.query(
        `INSERT INTO files (
           id, upload_session_id, collection_id, original_name, safe_name, object_key,
           mime_type, size_bytes, status, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)`,
        [
          fileId,
          row.session_id,
          session.collection!.id,
          metadata.name,
          sanitizeFilename(metadata.name),
          objectKey,
          metadata.type,
          metadata.size,
          row.expires_at,
        ],
      );
      const remaining = Math.max(
        1,
        Number(row.max_total_size_bytes) - Number(row.total_bytes) - allocatedBytes,
      );
      const upload = await getStorage().createUploadPost(
        objectKey,
        metadata.type,
        Math.min(Number(row.max_file_size_bytes), remaining),
      );
      items.push({ id: fileId, name: metadata.name, size: metadata.size, type: metadata.type, upload });
      allocatedBytes += metadata.size;
    }
    return items;
  });

  await recordAudit({
    actor: "guest",
    action: "guest.files_added_initiated",
    targetType: "upload_session",
    targetId: row.session_id,
    metadata: { count: files.length, fileIds: prepared.map((file) => file.id) },
    ipHash: context.ipHash,
  });

  return { sessionId: row.session_id, collectionId: session.collection.id, files: prepared };
}

export async function completeAddFiles(
  token: string,
  fileIds: string[],
  context: { ipHash: string | null },
): Promise<{ added: number; session: ManagedSession }> {
  const row = await resolveManagementToken(token);
  const session = await buildManagedSession(row);
  if (!session.canAddFiles) throw new ApiError(403, "ADD_FILES_BLOCKED", session.addFilesBlockedReason ?? "Files cannot be added.");
  if (!session.collection) throw Errors.conflict("This upload has no collection.");
  const collection = session.collection;

  const pendingResult = await query<{
    id: string;
    original_name: string;
    object_key: string;
    mime_type: string;
    size_bytes: string | number;
  }>(
    `SELECT id, original_name, object_key, mime_type, size_bytes FROM files
     WHERE upload_session_id = $1 AND collection_id = $2 AND status = 'pending' AND id = ANY($3::uuid[])`,
    [row.session_id, collection.id, fileIds],
  );
  if (pendingResult.rows.length !== fileIds.length) {
    throw new ApiError(400, "INVALID_FILES", "One or more files are not pending for this collection.");
  }

  const storage = getStorage();
  const verified: Array<{ id: string; name: string; size: number; mime: string; etag: string | null }> = [];
  for (const file of pendingResult.rows) {
    const head = await storage.headObject(file.object_key);
    if (!head) throw new ApiError(400, "MISSING_UPLOAD", `"${file.original_name}" was not uploaded.`);
    if (head.size > Number(row.max_file_size_bytes)) {
      await storage.deleteObject(file.object_key).catch(() => undefined);
      throw new ApiError(413, "FILE_TOO_LARGE", `"${file.original_name}" exceeds the per-file size limit.`);
    }
    const mime = await verifyObjectMime(file.object_key, file.mime_type);
    verified.push({ id: file.id, name: file.original_name, size: head.size, mime, etag: head.etag });
  }

  const addedBytes = verified.reduce((sum, file) => sum + file.size, 0);
  const totalFiles = Number(row.file_count) + verified.length;
  if (totalFiles > Number(row.max_files)) {
    await deleteFilesByIds({ fileIds: verified.map((file) => file.id), reason: "aborted" }).catch(() => undefined);
    throw new ApiError(400, "UPLOAD_FILE_LIMIT", "Adding these files would exceed this upload's file limit.");
  }
  if (Number(row.total_bytes) + addedBytes > Number(row.max_total_size_bytes)) {
    await deleteFilesByIds({ fileIds: verified.map((file) => file.id), reason: "aborted" }).catch(() => undefined);
    throw new ApiError(
      413,
      "UPLOAD_TOO_LARGE",
      `These files total ${(addedBytes / (1024 * 1024)).toFixed(1)} MB. The collection has ${(
        (Number(row.max_total_size_bytes) - Number(row.total_bytes)) /
        (1024 * 1024)
      ).toFixed(1)} MB remaining under its original aggregate limit.`,
    );
  }

  await withTransaction(async (client) => {
    const locked = await client.query<{ status: string; expires_at: Date }>(
      "SELECT status, expires_at FROM upload_sessions WHERE id = $1 FOR UPDATE",
      [row.session_id],
    );
    if (locked.rows[0]?.status !== "active" || locked.rows[0].expires_at.getTime() <= Date.now()) {
      throw Errors.gone("The original sharing period has ended.");
    }
    for (const file of verified) {
      await client.query(
        `UPDATE files SET status = 'active', size_bytes = $2, mime_type = $3, checksum = $4, uploaded_at = now()
         WHERE id = $1 AND status = 'pending'`,
        [file.id, file.size, file.mime, file.etag],
      );
    }
    await client.query(
      `UPDATE collections SET
         file_count = (SELECT count(*) FROM files WHERE collection_id = $1 AND status = 'active'),
         total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE collection_id = $1 AND status = 'active')
       WHERE id = $1`,
      [collection.id],
    );
    await client.query(
      `UPDATE upload_sessions SET
         file_count = (SELECT count(*) FROM files WHERE upload_session_id = $1 AND status = 'active'),
         total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE upload_session_id = $1 AND status = 'active')
       WHERE id = $1`,
      [row.session_id],
    );
  });

  const omitted = await query<{ id: string }>(
    `SELECT id FROM files WHERE upload_session_id = $1 AND status = 'pending' AND id <> ALL($2::uuid[])`,
    [row.session_id, fileIds],
  );
  if (omitted.rows.length > 0) {
    await deleteFilesByIds({ fileIds: omitted.rows.map((file) => file.id), reason: "aborted" }).catch(() => undefined);
  }

  await recordAudit({
    actor: "guest",
    action: "guest.files_added",
    targetType: "upload_session",
    targetId: row.session_id,
    metadata: { count: verified.length, fileIds: verified.map((file) => file.id) },
    ipHash: context.ipHash,
  });

  return {
    added: verified.length,
    session: await buildManagedSession(await resolveManagementToken(token)),
  };
}

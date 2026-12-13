import type { PoolClient } from "pg";
import { query, withTransaction } from "@/lib/db";
import { absoluteUrl } from "@/lib/env";
import { ApiError, Errors } from "@/lib/errors";
import { hashPassword, newId, randomToken, safeEqual, sha256, tokenPrefix } from "@/lib/crypto";
import { getStorage, buildObjectKey, sanitizeFilename, verifyObjectMime } from "@/lib/storage";
import { getGuestPlan, getPlanBySlug, validateUploadRequest } from "@/lib/services/plans";
import { getSettings } from "@/lib/services/settings";
import { deleteFilesByIds } from "@/lib/services/deletion";
import type { FileMetadataInput } from "@/lib/validation";
import type { UploadItem } from "@/lib/types";

interface SessionRow {
  id: string;
  status: "pending" | "active" | "expired" | "deleted";
  mode: "individual" | "collection";
  plan_id: string | null;
  password_hash: string | null;
  expires_at: Date;
  download_limit: number | null;
  max_files: number;
  max_file_size_bytes: string | number;
  max_total_size_bytes: string | number;
  total_bytes: string | number;
  file_count: number;
  upload_secret_hash: string;
  upload_secret_expires_at: Date;
  management_token_expires_at: Date;
  completed_at: Date | null;
  deleted_at: Date | null;
  created_at: Date;
}

interface FileRow {
  id: string;
  upload_session_id: string;
  collection_id: string | null;
  original_name: string;
  safe_name: string;
  object_key: string;
  mime_type: string;
  size_bytes: string | number;
  status: string;
  expires_at: Date;
  created_at: Date;
}

interface ShareLinkRow {
  id: string;
  kind: "file" | "collection";
  token: string;
  file_id: string | null;
  collection_id: string | null;
  status: string;
  expires_at: Date;
  download_limit: number | null;
  download_count: number;
}

export interface UploadInitResult {
  uploadId: string;
  uploadSecret: string;
  mode: "individual" | "collection";
  collection: { id: string; name: string } | null;
  files: UploadItem[];
  shareLinks: Array<{ id: string; kind: "file" | "collection"; url: string; token: string; fileId: string | null }>;
  manageUrl: string;
  managementToken: string;
  expiresAt: string;
  managementExpiresAt: string;
  plan: { name: string; slug: string };
  limits: {
    maxFiles: number;
    maxFileSizeBytes: number;
    maxTotalSizeBytes: number;
  };
}

export function shareLinkUrl(kind: "file" | "collection", token: string): string {
  return absoluteUrl(`${kind === "collection" ? "/c" : "/s"}/${token}`);
}

function collectionNameFor(input: { collectionName?: string }, files: FileMetadataInput[]): string {
  const provided = input.collectionName?.trim();
  if (provided) return provided;
  if (files.length === 1) return files[0].name;
  return `${files.length}-file collection`;
}

async function createShareLinks(
  client: PoolClient,
  session: { id: string; mode: "individual" | "collection"; expires_at: Date; download_limit: number | null },
  collectionId: string | null,
  files: Array<{ id: string }>,
): Promise<void> {
  if (session.mode === "collection" && collectionId) {
    const token = randomToken(32);
    await client.query(
      `INSERT INTO share_links (upload_session_id, collection_id, kind, token, token_prefix, status, expires_at, download_limit)
       VALUES ($1, $2, 'collection', $3, $4, 'pending', $5, $6)`,
      [session.id, collectionId, token, tokenPrefix(token), session.expires_at, session.download_limit],
    );
    return;
  }
  for (const file of files) {
    const token = randomToken(32);
    await client.query(
      `INSERT INTO share_links (upload_session_id, file_id, kind, token, token_prefix, status, expires_at, download_limit)
       VALUES ($1, $2, 'file', $3, $4, 'pending', $5, $6)`,
      [session.id, file.id, token, tokenPrefix(token), session.expires_at, session.download_limit],
    );
  }
}

async function shareLinksForSession(sessionId: string): Promise<ShareLinkRow[]> {
  const result = await query<ShareLinkRow>(
    `SELECT id, kind, token, file_id, collection_id, status, expires_at, download_limit, download_count
     FROM share_links WHERE upload_session_id = $1 ORDER BY created_at ASC`,
    [sessionId],
  );
  return result.rows;
}

export async function initUpload(
  input: {
    planSlug?: string;
    files: FileMetadataInput[];
    settings: { mode: "individual" | "collection"; collectionName?: string; expirationHours?: number; downloadLimit: number | null; password?: string };
  },
  context: { ipHash: string | null; userAgent: string | null },
): Promise<UploadInitResult> {
  const plan = input.planSlug ? await getPlanBySlug(input.planSlug) : await getGuestPlan();
  if (!plan) throw Errors.badRequest("The selected plan is not available.");
  if (!plan.isActive || plan.isComingSoon) throw Errors.badRequest("The selected plan is not available yet.");
  if (plan.priceCents > 0) {
    throw Errors.badRequest("Paid checkout is not enabled. Choose the free plan or contact the operator.");
  }
  if (input.settings.mode === "individual" && input.files.length > 1) {
    throw Errors.badRequest("Individual sharing supports one file. Choose collection sharing for multiple files.");
  }
  const expirationHours = input.settings.expirationHours ?? plan.defaultExpirationHours;
  await validateUploadRequest(plan, input.files, { ...input.settings, expirationHours });
  const platformSettings = await getSettings();
  const now = Date.now();
  const expiresAt = new Date(now + expirationHours * 60 * 60 * 1000);
  const managementExpiresAt = new Date(
    Math.min(now + platformSettings.managementLinkTtlHours * 60 * 60 * 1000, expiresAt.getTime()),
  );
  const uploadSecret = randomToken(32);
  const managementToken = randomToken(32);
  const sessionId = newId();
  const passwordHash = input.settings.password ? await hashPassword(input.settings.password) : null;
  const maxTotalSizeBytes = Math.min(
    plan.maxUploadSizeBytes,
    input.settings.mode === "collection" ? plan.maxCollectionSizeBytes : plan.maxUploadSizeBytes,
  );

  const prepared = await withTransaction(async (client) => {
    const sessionResult = await client.query<{ id: string }>(
      `INSERT INTO upload_sessions (
         id, status, mode, plan_id, password_hash, expires_at, download_limit,
         max_files, max_file_size_bytes, max_total_size_bytes,
         upload_secret_hash, upload_secret_expires_at, management_token_expires_at, ip_hash, user_agent
       ) VALUES ($1, 'pending', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id`,
      [
        sessionId,
        input.settings.mode,
        plan.id,
        passwordHash,
        expiresAt,
        input.settings.downloadLimit,
        plan.maxFilesPerUpload,
        plan.maxFileSizeBytes,
        maxTotalSizeBytes,
        sha256(uploadSecret),
        new Date(now + 60 * 60 * 1000),
        managementExpiresAt,
        context.ipHash,
        context.userAgent?.slice(0, 300) ?? null,
      ],
    );

    let collection: { id: string; name: string } | null = null;
    if (input.settings.mode === "collection") {
      const name = collectionNameFor(input.settings, input.files);
      const collectionResult = await client.query<{ id: string; name: string }>(
        "INSERT INTO collections (upload_session_id, name) VALUES ($1, $2) RETURNING id, name",
        [sessionId, name],
      );
      collection = collectionResult.rows[0];
    }

    const files: Array<{ id: string; row: FileRow; upload: UploadItem["upload"] }> = [];
    let allocatedBytes = 0;
    for (const metadata of input.files) {
      const fileId = newId();
      const objectKey = buildObjectKey(sessionId, fileId, metadata.name);
      const fileResult = await client.query<FileRow>(
        `INSERT INTO files (
           id, upload_session_id, collection_id, original_name, safe_name, object_key,
           mime_type, size_bytes, status, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9)
         RETURNING id, upload_session_id, collection_id, original_name, safe_name, object_key,
           mime_type, size_bytes, status, expires_at, created_at`,
        [
          fileId,
          sessionId,
          collection?.id ?? null,
          metadata.name,
          sanitizeFilename(metadata.name),
          objectKey,
          metadata.type,
          metadata.size,
          expiresAt,
        ],
      );
      const remaining = Math.max(1, maxTotalSizeBytes - allocatedBytes);
      const policyMax = Math.min(plan.maxFileSizeBytes, remaining);
      const upload = await getStorage().createUploadPost(objectKey, metadata.type, policyMax);
      files.push({ id: fileId, row: fileResult.rows[0], upload });
      allocatedBytes += metadata.size;
    }

    await createShareLinks(
      client,
      { id: sessionId, mode: input.settings.mode, expires_at: expiresAt, download_limit: input.settings.downloadLimit },
      collection?.id ?? null,
      files.map((file) => ({ id: file.id })),
    );

    await client.query(
      `INSERT INTO management_tokens (upload_session_id, token_hash, token_prefix, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [sessionId, sha256(managementToken), tokenPrefix(managementToken), managementExpiresAt],
    );

    return { collection, files, sessionResult };
  });

  const links = await shareLinksForSession(sessionId);
  return {
    uploadId: prepared.sessionResult.rows[0].id,
    uploadSecret,
    mode: input.settings.mode,
    collection: prepared.collection,
    files: prepared.files.map((file) => ({
      id: file.id,
      name: file.row.original_name,
      size: Number(file.row.size_bytes),
      type: file.row.mime_type,
      upload: file.upload,
    })),
    shareLinks: links.map((link) => ({
      id: link.id,
      kind: link.kind,
      token: link.token,
      url: shareLinkUrl(link.kind, link.token),
      fileId: link.file_id,
    })),
    manageUrl: absoluteUrl(`/manage/${managementToken}`),
    managementToken,
    expiresAt: expiresAt.toISOString(),
    managementExpiresAt: managementExpiresAt.toISOString(),
    plan: { name: plan.name, slug: plan.slug },
    limits: {
      maxFiles: plan.maxFilesPerUpload,
      maxFileSizeBytes: plan.maxFileSizeBytes,
      maxTotalSizeBytes,
    },
  };
}

export async function completeUpload(input: {
  uploadId: string;
  uploadSecret: string;
  fileIds?: string[];
}): Promise<{
  uploadId: string;
  alreadyCompleted: boolean;
  shareLinks: Array<{ id: string; kind: "file" | "collection"; url: string; token: string; fileId: string | null }>;
  files: Array<{ id: string; name: string; size: number; type: string }>;
  expiresAt: string;
  managementExpiresAt: string;
}> {
  const sessionResult = await query<SessionRow>("SELECT * FROM upload_sessions WHERE id = $1", [input.uploadId]);
  const session = sessionResult.rows[0];
  if (!session) throw Errors.notFound("Upload session not found.");
  if (session.status === "deleted") throw Errors.gone("This upload has been deleted.");
  if (!safeEqual(sha256(input.uploadSecret), session.upload_secret_hash)) {
    throw Errors.unauthorized("Invalid upload session credentials.");
  }
  if (session.status === "active") {
    const links = await shareLinksForSession(session.id);
    return {
      uploadId: session.id,
      alreadyCompleted: true,
      shareLinks: links.map((link) => ({
        id: link.id,
        kind: link.kind,
        token: link.token,
        url: shareLinkUrl(link.kind, link.token),
        fileId: link.file_id,
      })),
      files: [],
      expiresAt: session.expires_at.toISOString(),
      managementExpiresAt: session.management_token_expires_at.toISOString(),
    };
  }
  if (session.status !== "pending") throw Errors.gone("This upload can no longer be completed.");
  if (session.upload_secret_expires_at.getTime() <= Date.now()) {
    throw Errors.gone("The upload session has expired. Start a new upload.");
  }

  const pendingResult = await query<FileRow>(
    `SELECT id, upload_session_id, collection_id, original_name, safe_name, object_key,
       mime_type, size_bytes, status, expires_at, created_at
     FROM files WHERE upload_session_id = $1 AND status = 'pending' ORDER BY created_at`,
    [session.id],
  );
  const pending = pendingResult.rows;
  if (pending.length === 0) throw Errors.badRequest("There are no files to complete.");
  const requested = input.fileIds ? new Set(input.fileIds) : null;
  const selected = requested ? pending.filter((file) => requested.has(file.id)) : pending;
  if (selected.length === 0) throw Errors.badRequest("No valid files were selected.");
  if (requested && selected.length !== requested.size) {
    throw Errors.badRequest("One or more files do not belong to this upload.");
  }
  const omitted = pending.filter((file) => !selected.some((item) => item.id === file.id));

  const storage = getStorage();
  const verified: Array<{ file: FileRow; size: number; mime: string; etag: string | null }> = [];
  const invalid: Array<{ file: FileRow; message: string }> = [];
  for (const file of selected) {
    const head = await storage.headObject(file.object_key);
    if (!head) {
      invalid.push({ file, message: `"${file.original_name}" was not uploaded.` });
      continue;
    }
    if (head.size > Number(session.max_file_size_bytes)) {
      await storage.deleteObject(file.object_key).catch(() => undefined);
      invalid.push({ file, message: `"${file.original_name}" exceeds the per-file size limit.` });
      continue;
    }
    let mime = file.mime_type;
    try {
      mime = await verifyObjectMime(file.object_key, file.mime_type);
    } catch (error) {
      await storage.deleteObject(file.object_key).catch(() => undefined);
      invalid.push({
        file,
        message: error instanceof ApiError ? error.message : `"${file.original_name}" could not be verified.`,
      });
      continue;
    }
    verified.push({ file, size: head.size, mime, etag: head.etag });
  }
  if (invalid.length > 0) {
    throw new ApiError(
      400,
      "UPLOAD_VERIFICATION_FAILED",
      "Some files could not be verified. Remove them and try again.",
      invalid.map((item) => ({ fileId: item.file.id, name: item.file.original_name, message: item.message })),
    );
  }

  const totalBytes = verified.reduce((sum, item) => sum + item.size, 0);
  if (totalBytes > Number(session.max_total_size_bytes)) {
    await deleteFilesByIds({
      fileIds: verified.map((item) => item.file.id),
      reason: "aborted",
    }).catch(() => undefined);
    throw new ApiError(
      413,
      "UPLOAD_TOO_LARGE",
      `The uploaded files total ${(totalBytes / (1024 * 1024)).toFixed(
        1,
      )} MB, above this upload's ${(Number(session.max_total_size_bytes) / (1024 * 1024)).toFixed(
        0,
      )} MB aggregate limit. Remove files and start a new upload.`,
    );
  }

  await withTransaction(async (client) => {
    const locked = await client.query<SessionRow>("SELECT * FROM upload_sessions WHERE id = $1 FOR UPDATE", [
      session.id,
    ]);
    if (locked.rows[0].status !== "pending") throw Errors.conflict("This upload was already completed.");
    for (const item of verified) {
      await client.query(
        `UPDATE files SET status = 'active', size_bytes = $2, mime_type = $3, checksum = $4, uploaded_at = now()
         WHERE id = $1 AND status = 'pending'`,
        [item.file.id, item.size, item.mime, item.etag],
      );
    }
    await client.query(
      `UPDATE upload_sessions SET status = 'active', completed_at = now() WHERE id = $1`,
      [session.id],
    );
    await client.query(
      `UPDATE share_links SET status = CASE
         WHEN kind = 'collection' THEN 'active'
         WHEN file_id = ANY($2::uuid[]) THEN 'active'
         ELSE 'revoked'
       END,
       revoked_at = CASE WHEN kind = 'file' AND NOT (file_id = ANY($2::uuid[])) THEN now() ELSE revoked_at END
       WHERE upload_session_id = $1 AND status = 'pending'`,
      [session.id, verified.map((item) => item.file.id)],
    );
    await client.query(
      `UPDATE collections SET
         file_count = (SELECT count(*) FROM files WHERE collection_id = collections.id AND status = 'active'),
         total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE collection_id = collections.id AND status = 'active')
       WHERE upload_session_id = $1`,
      [session.id],
    );
    await client.query(
      `UPDATE upload_sessions SET
         file_count = (SELECT count(*) FROM files WHERE upload_session_id = $1 AND status = 'active'),
         total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE upload_session_id = $1 AND status = 'active')
       WHERE id = $1`,
      [session.id],
    );
  });

  if (omitted.length > 0) {
    await deleteFilesByIds({ fileIds: omitted.map((file) => file.id), reason: "aborted" }).catch(() => undefined);
  }

  const links = await shareLinksForSession(session.id);
  const activeLinks = links.filter((link) => link.status === "active");
  return {
    uploadId: session.id,
    alreadyCompleted: false,
    shareLinks: activeLinks.map((link) => ({
      id: link.id,
      kind: link.kind,
      token: link.token,
      url: shareLinkUrl(link.kind, link.token),
      fileId: link.file_id,
    })),
    files: verified.map((item) => ({
      id: item.file.id,
      name: item.file.original_name,
      size: item.size,
      type: item.mime,
    })),
    expiresAt: session.expires_at.toISOString(),
    managementExpiresAt: session.management_token_expires_at.toISOString(),
  };
}

export async function abortUpload(input: { uploadId: string; uploadSecret: string }): Promise<void> {
  const result = await query<SessionRow>("SELECT * FROM upload_sessions WHERE id = $1", [input.uploadId]);
  const session = result.rows[0];
  if (!session) throw Errors.notFound("Upload session not found.");
  if (!safeEqual(sha256(input.uploadSecret), session.upload_secret_hash)) {
    throw Errors.unauthorized("Invalid upload session credentials.");
  }
  if (session.status === "deleted") return;
  if (session.status !== "pending") throw Errors.conflict("Only an incomplete upload can be aborted.");
  await deleteFilesByIds({
    fileIds: (
      await query<{ id: string }>("SELECT id FROM files WHERE upload_session_id = $1", [session.id])
    ).rows.map((row) => row.id),
    reason: "aborted",
  });
  await withTransaction(async (client) => {
    await client.query(
      "UPDATE share_links SET status = 'revoked', revoked_at = now() WHERE upload_session_id = $1 AND status = 'pending'",
      [session.id],
    );
    await client.query(
      "UPDATE management_tokens SET revoked_at = now() WHERE upload_session_id = $1 AND revoked_at IS NULL",
      [session.id],
    );
    await client.query("UPDATE upload_sessions SET status = 'deleted', deleted_at = now() WHERE id = $1", [session.id]);
  });
}

export async function getSessionById(sessionId: string): Promise<SessionRow | null> {
  const result = await query<SessionRow>("SELECT * FROM upload_sessions WHERE id = $1", [sessionId]);
  return result.rows[0] ?? null;
}

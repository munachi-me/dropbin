import type { PoolClient } from "pg";
import { query, withTransaction } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { recordAudit } from "@/lib/services/audit";
import { ensureTombstoneTable, recordShareTombstone } from "@/lib/services/tombstones";

export type DeletionReason = "expired" | "guest_delete" | "admin_delete" | "collection_delete" | "aborted";

export interface FileDeletionResult {
  fileId: string;
  name: string;
  status: "deleted" | "failed" | "skipped";
  error?: string;
}

interface FileForDeletion {
  id: string;
  name: string;
  object_key: string;
  status: string;
  upload_session_id: string;
  collection_id: string | null;
}

interface DeletionJobRow {
  id: string;
  file_id: string | null;
  upload_session_id: string | null;
  object_key: string;
  status: string;
  attempts: number;
}

export async function updateCollectionCounts(client: PoolClient, collectionId: string | null): Promise<void> {
  if (!collectionId) return;
  await client.query(
    `UPDATE collections SET
       file_count = (SELECT count(*) FROM files WHERE collection_id = $1 AND status = 'active' AND expires_at > now()),
       total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE collection_id = $1 AND status = 'active' AND expires_at > now())
     WHERE id = $1`,
    [collectionId],
  );
}

export async function updateSessionCounts(client: PoolClient, sessionId: string): Promise<void> {
  await client.query(
    `UPDATE upload_sessions SET
       file_count = (SELECT count(*) FROM files WHERE upload_session_id = $1 AND status = 'active' AND expires_at > now()),
       total_bytes = (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE upload_session_id = $1 AND status = 'active' AND expires_at > now())
     WHERE id = $1`,
    [sessionId],
  );
}

async function finalizeDeletedFile(
  client: PoolClient,
  file: FileForDeletion,
  jobId: string,
): Promise<void> {
  await client.query(
    `UPDATE files SET status = 'deleted', deleted_at = now(), deletion_error = NULL
     WHERE id = $1 AND status <> 'deleted'`,
    [file.id],
  );
  await client.query(
    `UPDATE deletion_jobs SET status = 'completed', completed_at = now(), last_error = NULL
     WHERE id = $1`,
    [jobId],
  );
  const links = await client.query<{ token: string; kind: "file" | "collection"; expires_at: Date }>(
    `UPDATE share_links SET status = 'revoked', revoked_at = COALESCE(revoked_at, now())
     WHERE file_id = $1 AND status IN ('active', 'pending')
     RETURNING token, kind, expires_at`,
    [file.id],
  );
  for (const link of links.rows) {
    await recordShareTombstone(
      {
        token: link.token,
        kind: link.kind,
        state: "revoked",
        revokedAt: new Date(),
        expiredAt: link.expires_at,
      },
      client,
    );
  }
  await updateCollectionCounts(client, file.collection_id);
  await updateSessionCounts(client, file.upload_session_id);
}

async function recordFailure(
  client: PoolClient,
  file: FileForDeletion,
  jobId: string,
  message: string,
): Promise<void> {
  const safeMessage = message.slice(0, 500);
  await client.query(
    `UPDATE files SET status = 'deletion_failed', deletion_error = $2 WHERE id = $1 AND status <> 'deleted'`,
    [file.id, safeMessage],
  );
  await client.query(
    `UPDATE deletion_jobs SET status = 'failed', last_error = $2, attempts = attempts + 1 WHERE id = $1`,
    [jobId, safeMessage],
  );
  await updateCollectionCounts(client, file.collection_id);
  await updateSessionCounts(client, file.upload_session_id);
}

export async function attemptDeletionJob(jobId: string): Promise<{ ok: boolean; error?: string }> {
  const jobResult = await query<DeletionJobRow>(
    "SELECT id, file_id, upload_session_id, object_key, status, attempts FROM deletion_jobs WHERE id = $1",
    [jobId],
  );
  const job = jobResult.rows[0];
  if (!job) return { ok: false, error: "Deletion job not found" };
  if (job.status === "completed") return { ok: true };
  if (!job.file_id) {
    await query(
      "UPDATE deletion_jobs SET status = 'completed', completed_at = now(), last_error = NULL WHERE id = $1",
      [jobId],
    );
    return { ok: true };
  }
  const fileResult = await query<FileForDeletion>(
    `SELECT id, original_name AS name, object_key, status, upload_session_id, collection_id
     FROM files WHERE id = $1`,
    [job.file_id],
  );
  const file = fileResult.rows[0];
  if (!file) {
    await query(
      "UPDATE deletion_jobs SET status = 'completed', completed_at = now(), last_error = NULL WHERE id = $1",
      [jobId],
    );
    return { ok: true };
  }
  if (file.status === "deleted") {
    await withTransaction(async (client) => {
      await finalizeDeletedFile(client, file, jobId);
    });
    return { ok: true };
  }

  await ensureTombstoneTable();
  await query("UPDATE deletion_jobs SET status = 'processing' WHERE id = $1", [jobId]);
  try {
    await getStorage().deleteObject(job.object_key);
    await withTransaction(async (client) => {
      await finalizeDeletedFile(client, file, jobId);
    });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Storage deletion failed";
    await withTransaction(async (client) => {
      await recordFailure(client, file, jobId, message);
    });
    return { ok: false, error: message };
  }
}

export async function deleteFilesByIds(input: {
  fileIds: string[];
  reason: DeletionReason;
  adminId?: string | null;
  ipHash?: string | null;
}): Promise<FileDeletionResult[]> {
  await ensureTombstoneTable();
  const jobs = await withTransaction(async (client) => {
    const filesResult = await client.query<FileForDeletion>(
      `SELECT id, original_name AS name, object_key, status, upload_session_id, collection_id
       FROM files WHERE id = ANY($1::uuid[]) FOR UPDATE`,
      [input.fileIds],
    );
    const files = filesResult.rows;
    const created: Array<{ jobId: string; file: FileForDeletion }> = [];
    for (const file of files) {
      if (file.status === "deleted") {
        created.push({ jobId: "", file });
        continue;
      }
      await client.query(
        `UPDATE files SET status = 'deleting' WHERE id = $1 AND status IN ('pending', 'active', 'expired', 'deletion_failed', 'deleting')`,
        [file.id],
      );
      const jobResult = await client.query<{ id: string }>(
        `INSERT INTO deletion_jobs (file_id, upload_session_id, object_key, reason, status, requested_by_admin_id)
         VALUES ($1, $2, $3, $4, 'pending', $5)
         ON CONFLICT (file_id) WHERE status <> 'completed' AND file_id IS NOT NULL
         DO UPDATE SET status = 'pending', reason = EXCLUDED.reason, last_error = NULL,
           requested_by_admin_id = COALESCE(EXCLUDED.requested_by_admin_id, deletion_jobs.requested_by_admin_id)
         RETURNING id`,
        [file.id, file.upload_session_id, file.object_key, input.reason, input.adminId ?? null],
      );
      created.push({ jobId: jobResult.rows[0].id, file });
    }
    return created;
  });

  const results: FileDeletionResult[] = [];
  for (const entry of jobs) {
    if (entry.file.status === "deleted" || !entry.jobId) {
      results.push({ fileId: entry.file.id, name: entry.file.name, status: "deleted" });
      continue;
    }
    const attempt = await attemptDeletionJob(entry.jobId);
    results.push({
      fileId: entry.file.id,
      name: entry.file.name,
      status: attempt.ok ? "deleted" : "failed",
      error: attempt.error,
    });
  }

  if (input.adminId) {
    for (const result of results) {
      await recordAudit({
        adminId: input.adminId,
        action: result.status === "deleted" ? "file.deleted" : "file.delete_failed",
        targetType: "file",
        targetId: result.fileId,
        metadata: { name: result.name, reason: input.reason, error: result.error ?? null },
        ipHash: input.ipHash,
      });
    }
  }
  return results;
}

export async function retryDeletionJob(
  jobId: string,
  adminId: string,
  ipHash: string | null,
): Promise<{ ok: boolean; error?: string }> {
  const result = await attemptDeletionJob(jobId);
  await recordAudit({
    adminId,
    action: result.ok ? "cleanup.deletion_retried" : "cleanup.deletion_retry_failed",
    targetType: "deletion_job",
    targetId: jobId,
    metadata: { error: result.error ?? null },
    ipHash,
  });
  return result;
}

export async function markSessionDeleted(
  sessionId: string,
  adminId: string | null,
  reason: DeletionReason,
  ipHash: string | null,
): Promise<{ deleted: number; failed: number }> {
  const files = await query<{ id: string }>(
    "SELECT id FROM files WHERE upload_session_id = $1 AND status <> 'deleted'",
    [sessionId],
  );
  const results = await deleteFilesByIds({
    fileIds: files.rows.map((row) => row.id),
    reason,
    adminId,
    ipHash,
  });
  await withTransaction(async (client) => {
    const links = await client.query<{ token: string; kind: "file" | "collection"; expires_at: Date }>(
      `UPDATE share_links SET status = 'revoked', revoked_at = COALESCE(revoked_at, now())
       WHERE upload_session_id = $1 AND status IN ('active', 'pending')
       RETURNING token, kind, expires_at`,
      [sessionId],
    );
    for (const link of links.rows) {
      await recordShareTombstone(
        {
          token: link.token,
          kind: link.kind,
          state: "revoked",
          revokedAt: new Date(),
          expiredAt: link.expires_at,
        },
        client,
      );
    }
    await client.query(
      "UPDATE management_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE upload_session_id = $1",
      [sessionId],
    );
    await client.query(
      "UPDATE collections SET deleted_at = COALESCE(deleted_at, now()) WHERE upload_session_id = $1",
      [sessionId],
    );
    await client.query(
      "UPDATE upload_sessions SET status = 'deleted', deleted_at = now() WHERE id = $1",
      [sessionId],
    );
  });
  return {
    deleted: results.filter((result) => result.status === "deleted").length,
    failed: results.filter((result) => result.status === "failed").length,
  };
}

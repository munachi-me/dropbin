import { getPool, query } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { deleteFilesByIds, retryDeletionJob } from "@/lib/services/deletion";
import { getSettings, recordCleanupRun } from "@/lib/services/settings";
import { recordAudit } from "@/lib/services/audit";

export interface CleanupSummary {
  runId: string;
  status: "completed" | "partial" | "failed";
  filesFound: number;
  filesDeleted: number;
  filesFailed: number;
  linksExpired: number;
  sessionsExpired: number;
  staleSessionsCleaned: number;
  error: string | null;
}

const CLEANUP_LOCK_ID = 918273;

export async function runCleanup(input: {
  triggeredBy: "cron" | "admin" | "system" | "script";
  adminId?: string | null;
  ipHash?: string | null;
}): Promise<CleanupSummary> {
  const client = await getPool().connect();
  const lock = await client.query<{ locked: boolean }>("SELECT pg_try_advisory_lock($1) AS locked", [
    CLEANUP_LOCK_ID,
  ]);
  if (!lock.rows[0].locked) {
    client.release();
    throw Errors.conflict("A cleanup run is already in progress.");
  }

  const runResult = await query<{ id: string }>(
    `INSERT INTO cleanup_runs (status, triggered_by, admin_id) VALUES ('running', $1, $2) RETURNING id`,
    [input.triggeredBy, input.adminId ?? null],
  );
  const runId = runResult.rows[0].id;
  let filesFound = 0;
  let filesDeleted = 0;
  let filesFailed = 0;
  let linksExpired = 0;
  let sessionsExpired = 0;
  let staleSessionsCleaned = 0;
  let errorMessage: string | null = null;

  try {
    const settings = await getSettings();
    const batchSize = settings.cleanupBatchSize;
    const candidates = await query<{ id: string }>(
      `SELECT id FROM files
       WHERE (status IN ('active', 'expired') AND expires_at <= now())
          OR status = 'deletion_failed'
          OR (status = 'deleting' AND updated_at < now() - interval '1 hour')
       ORDER BY expires_at ASC
       LIMIT $1`,
      [batchSize],
    );
    filesFound = candidates.rows.length;
    if (candidates.rows.length > 0) {
      const results = await deleteFilesByIds({
        fileIds: candidates.rows.map((row) => row.id),
        reason: "expired",
      });
      filesDeleted = results.filter((result) => result.status === "deleted").length;
      filesFailed = results.filter((result) => result.status === "failed").length;
    }

    const links = await query(
      `UPDATE share_links SET status = 'expired'
       WHERE status = 'active' AND expires_at <= now()`,
    );
    linksExpired = links.rowCount ?? 0;

    const sessions = await query(
      `UPDATE upload_sessions SET status = 'expired'
       WHERE status = 'active' AND expires_at <= now()`,
    );
    sessionsExpired = sessions.rowCount ?? 0;

    const stale = await query<{ id: string }>(
      `SELECT id FROM upload_sessions
       WHERE status = 'pending' AND created_at < now() - interval '24 hours'
       LIMIT 50`,
    );
    for (const session of stale.rows) {
      const files = await query<{ id: string }>("SELECT id FROM files WHERE upload_session_id = $1", [
        session.id,
      ]);
      await deleteFilesByIds({ fileIds: files.rows.map((file) => file.id), reason: "aborted" });
      await query(
        `UPDATE share_links SET status = 'revoked', revoked_at = now()
         WHERE upload_session_id = $1 AND status IN ('pending', 'active')`,
        [session.id],
      );
      await query(
        "UPDATE management_tokens SET revoked_at = now() WHERE upload_session_id = $1 AND revoked_at IS NULL",
        [session.id],
      );
      await query(
        "UPDATE upload_sessions SET status = 'deleted', deleted_at = now() WHERE id = $1",
        [session.id],
      );
      staleSessionsCleaned += 1;
    }

    await query("DELETE FROM rate_limits WHERE reset_at < now() - interval '1 day'");

    const status = filesFailed > 0 ? "partial" : "completed";
    const finishedAt = new Date().toISOString();
    await query(
      `UPDATE cleanup_runs SET status = $2, files_found = $3, files_deleted = $4, files_failed = $5,
         links_expired = $6, finished_at = now(), metadata = $7::jsonb
       WHERE id = $1`,
      [
        runId,
        status,
        filesFound,
        filesDeleted,
        filesFailed,
        linksExpired,
        JSON.stringify({ sessionsExpired, staleSessionsCleaned }),
      ],
    );
    await recordCleanupRun({
      runId,
      status,
      finishedAt,
      filesFound,
      filesDeleted,
      filesFailed,
    });
    await recordAudit({
      adminId: input.adminId ?? null,
      actor: input.adminId ? "admin" : "system",
      action: "cleanup.completed",
      targetType: "cleanup_run",
      targetId: runId,
      metadata: { filesFound, filesDeleted, filesFailed, linksExpired, sessionsExpired, staleSessionsCleaned },
      ipHash: input.ipHash ?? null,
    });
    return {
      runId,
      status,
      filesFound,
      filesDeleted,
      filesFailed,
      linksExpired,
      sessionsExpired,
      staleSessionsCleaned,
      error: null,
    };
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "Cleanup failed";
    await query(
      `UPDATE cleanup_runs SET status = 'failed', error = $2, files_found = $3, files_deleted = $4,
         files_failed = $5, finished_at = now() WHERE id = $1`,
      [runId, errorMessage.slice(0, 1000), filesFound, filesDeleted, filesFailed],
    ).catch(() => undefined);
    await recordCleanupRun({
      runId,
      status: "failed",
      finishedAt: new Date().toISOString(),
      filesFound,
      filesDeleted,
      filesFailed,
    }).catch(() => undefined);
    await recordAudit({
      adminId: input.adminId ?? null,
      actor: input.adminId ? "admin" : "system",
      action: "cleanup.failed",
      targetType: "cleanup_run",
      targetId: runId,
      metadata: { error: errorMessage },
      ipHash: input.ipHash ?? null,
    }).catch(() => undefined);
    return {
      runId,
      status: "failed",
      filesFound,
      filesDeleted,
      filesFailed,
      linksExpired,
      sessionsExpired,
      staleSessionsCleaned,
      error: errorMessage,
    };
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [CLEANUP_LOCK_ID]).catch(() => undefined);
    client.release();
  }
}

export async function getCleanupOverview() {
  const counts = await query<{
    expired_awaiting: string;
    deletion_failed: string;
    pending: string;
    completed: string;
    failed: string;
  }>(
    `SELECT
       (SELECT count(*) FROM files WHERE status = 'expired' OR (status = 'active' AND expires_at <= now())) AS expired_awaiting,
       (SELECT count(*) FROM files WHERE status = 'deletion_failed') AS deletion_failed,
       (SELECT count(*) FROM deletion_jobs WHERE status IN ('pending', 'processing')) AS pending,
       (SELECT count(*) FROM deletion_jobs WHERE status = 'completed') AS completed,
       (SELECT count(*) FROM deletion_jobs WHERE status = 'failed') AS failed`,
  );
  const lastRun = await query<{
    id: string;
    status: string;
    triggered_by: string;
    files_found: number;
    files_deleted: number;
    files_failed: number;
    error: string | null;
    started_at: Date;
    finished_at: Date | null;
  }>(
    `SELECT id, status, triggered_by, files_found, files_deleted, files_failed, error, started_at, finished_at
     FROM cleanup_runs ORDER BY started_at DESC LIMIT 1`,
  );
  const failedJobs = await query<{
    id: string;
    file_id: string | null;
    object_key: string;
    reason: string;
    attempts: number;
    last_error: string | null;
    created_at: Date;
    original_name: string | null;
    upload_session_id: string | null;
  }>(
    `SELECT j.id, j.file_id, j.object_key, j.reason, j.attempts, j.last_error, j.created_at,
       f.original_name, j.upload_session_id
     FROM deletion_jobs j LEFT JOIN files f ON f.id = j.file_id
     WHERE j.status = 'failed' ORDER BY j.created_at DESC LIMIT 50`,
  );
  const recentRuns = await query<{
    id: string;
    status: string;
    triggered_by: string;
    files_found: number;
    files_deleted: number;
    files_failed: number;
    started_at: Date;
    finished_at: Date | null;
  }>(
    `SELECT id, status, triggered_by, files_found, files_deleted, files_failed, started_at, finished_at
     FROM cleanup_runs ORDER BY started_at DESC LIMIT 10`,
  );
  return {
    counts: {
      expiredAwaiting: Number(counts.rows[0].expired_awaiting),
      deletionFailed: Number(counts.rows[0].deletion_failed),
      pending: Number(counts.rows[0].pending),
      completed: Number(counts.rows[0].completed),
      failed: Number(counts.rows[0].failed),
    },
    lastRun: lastRun.rows[0]
      ? {
          id: lastRun.rows[0].id,
          status: lastRun.rows[0].status,
          triggeredBy: lastRun.rows[0].triggered_by,
          filesFound: lastRun.rows[0].files_found,
          filesDeleted: lastRun.rows[0].files_deleted,
          filesFailed: lastRun.rows[0].files_failed,
          error: lastRun.rows[0].error,
          startedAt: lastRun.rows[0].started_at.toISOString(),
          finishedAt: lastRun.rows[0].finished_at?.toISOString() ?? null,
        }
      : null,
    failedJobs: failedJobs.rows.map((row) => ({
      id: row.id,
      fileId: row.file_id,
      objectKey: row.object_key,
      reason: row.reason,
      attempts: row.attempts,
      lastError: row.last_error,
      createdAt: row.created_at.toISOString(),
      fileName: row.original_name,
      uploadSessionId: row.upload_session_id,
    })),
    recentRuns: recentRuns.rows.map((row) => ({
      id: row.id,
      status: row.status,
      triggeredBy: row.triggered_by,
      filesFound: row.files_found,
      filesDeleted: row.files_deleted,
      filesFailed: row.files_failed,
      startedAt: row.started_at.toISOString(),
      finishedAt: row.finished_at?.toISOString() ?? null,
    })),
  };
}

export async function retryFileDeletion(fileId: string, adminId: string, ipHash: string | null) {
  const job = await query<{ id: string }>(
    "SELECT id FROM deletion_jobs WHERE file_id = $1 AND status = 'failed' ORDER BY created_at DESC LIMIT 1",
    [fileId],
  );
  if (!job.rows[0]) throw Errors.notFound("No failed deletion job exists for this file.");
  return retryDeletionJob(job.rows[0].id, adminId, ipHash);
}

export async function retryFailedDeletions(adminId: string, ipHash: string | null) {
  const jobs = await query<{ id: string }>(
    "SELECT id FROM deletion_jobs WHERE status = 'failed' ORDER BY created_at ASC LIMIT 50",
  );
  const results = [];
  for (const job of jobs.rows) {
    results.push({ jobId: job.id, ...(await retryDeletionJob(job.id, adminId, ipHash)) });
  }
  return results;
}

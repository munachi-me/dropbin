import { getPool, query, withTransaction } from "@/lib/db";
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
  sessionsPurged: number;
  purgeFailures: number;
  managementTokensRemoved: number;
  shareLinksRemoved: number;
  downloadEventsRemoved: number;
  deletionJobsRemoved: number;
  cleanupRunsRemoved: number;
  error: string | null;
}

const CLEANUP_LOCK_ID = 918273;

interface PurgeResult {
  files: number;
  shareLinks: number;
  managementTokens: number;
  downloadEvents: number;
  deletionJobs: number;
  collections: number;
}

async function purgeExpiredSession(sessionId: string): Promise<PurgeResult | null> {
  return withTransaction(async (client) => {
    const session = await client.query<{ expires_at: Date }>(
      "SELECT expires_at FROM upload_sessions WHERE id = $1 FOR UPDATE",
      [sessionId],
    );
    if (!session.rows[0] || session.rows[0].expires_at.getTime() > Date.now()) return null;

    const liveFiles = await client.query(
      "SELECT 1 FROM files WHERE upload_session_id = $1 AND status <> 'deleted' LIMIT 1",
      [sessionId],
    );
    if (liveFiles.rows.length > 0) return null;

    const unresolvedJobs = await client.query(
      `SELECT 1 FROM deletion_jobs j
       WHERE j.status IN ('pending', 'processing', 'failed')
         AND (j.upload_session_id = $1 OR j.file_id IN (
           SELECT id FROM files WHERE upload_session_id = $1
         ))
       LIMIT 1`,
      [sessionId],
    );
    if (unresolvedJobs.rows.length > 0) return null;

    const events = await client.query(
      `DELETE FROM download_events
       WHERE upload_session_id = $1
          OR file_id IN (SELECT id FROM files WHERE upload_session_id = $1)
          OR share_link_id IN (SELECT id FROM share_links WHERE upload_session_id = $1)`,
      [sessionId],
    );
    const jobs = await client.query(
      `DELETE FROM deletion_jobs
       WHERE status = 'completed'
         AND (upload_session_id = $1 OR file_id IN (
           SELECT id FROM files WHERE upload_session_id = $1
         ))`,
      [sessionId],
    );
    const tokens = await client.query("DELETE FROM management_tokens WHERE upload_session_id = $1", [sessionId]);
    const links = await client.query("DELETE FROM share_links WHERE upload_session_id = $1", [sessionId]);
    const files = await client.query("DELETE FROM files WHERE upload_session_id = $1", [sessionId]);
    const collections = await client.query("DELETE FROM collections WHERE upload_session_id = $1", [sessionId]);
    await client.query("DELETE FROM upload_sessions WHERE id = $1", [sessionId]);

    return {
      files: files.rowCount ?? 0,
      shareLinks: links.rowCount ?? 0,
      managementTokens: tokens.rowCount ?? 0,
      downloadEvents: events.rowCount ?? 0,
      deletionJobs: jobs.rowCount ?? 0,
      collections: collections.rowCount ?? 0,
    };
  });
}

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
  let sessionsPurged = 0;
  let purgeFailures = 0;
  let managementTokensRemoved = 0;
  let shareLinksRemoved = 0;
  let downloadEventsRemoved = 0;
  let deletionJobsRemoved = 0;
  let cleanupRunsRemoved = 0;
  let errorMessage: string | null = null;

  try {
    const settings = await getSettings();
    const batchSize = settings.cleanupBatchSize;

    // Expiry is enforced by request-time checks too. These updates keep the
    // stored lifecycle state aligned once the upload boundary has passed.
    const sessions = await query(
      `UPDATE upload_sessions SET status = 'expired'
       WHERE status IN ('active', 'pending') AND expires_at <= now()`,
    );
    sessionsExpired = sessions.rowCount ?? 0;

    const links = await query(
      `UPDATE share_links sl SET status = 'expired'
       FROM upload_sessions s
       WHERE sl.upload_session_id = s.id
         AND sl.status IN ('active', 'pending')
         AND (sl.expires_at <= now() OR s.expires_at <= now())`,
    );
    linksExpired = links.rowCount ?? 0;

    // Delete every object belonging to an expired upload, plus individually
    // expired files and abandoned uploads. A bounded batch keeps the run safe.
    const expired = await query<{ id: string }>(
      `SELECT f.id
       FROM files f
       JOIN upload_sessions s ON s.id = f.upload_session_id
       WHERE (
         (s.expires_at <= now() AND f.status <> 'deleted')
         OR (f.status IN ('active', 'expired') AND f.expires_at <= now())
         OR f.status = 'deletion_failed'
         OR (f.status = 'deleting' AND f.updated_at < now() - interval '1 hour')
       )
       ORDER BY f.expires_at ASC
       LIMIT $1`,
      [batchSize],
    );
    const candidateIds = new Set(expired.rows.map((row) => row.id));
    const abandoned = await query<{ id: string }>(
      `SELECT id FROM files
       WHERE status = 'pending' AND created_at < now() - interval '2 hours'
       ORDER BY created_at ASC LIMIT $1`,
      [batchSize],
    );
    for (const row of abandoned.rows) candidateIds.add(row.id);
    filesFound = candidateIds.size;

    if (candidateIds.size > 0) {
      const results = await deleteFilesByIds({
        fileIds: Array.from(candidateIds),
        reason: "expired",
      });
      filesDeleted = results.filter((result) => result.status === "deleted").length;
      filesFailed = results.filter((result) => result.status === "failed").length;
    }

    const stale = await query<{ id: string }>(
      `SELECT id FROM upload_sessions
       WHERE status = 'pending' AND created_at < now() - interval '2 hours'
       LIMIT 50`,
    );
    for (const session of stale.rows) {
      const files = await query<{ id: string }>("SELECT id FROM files WHERE upload_session_id = $1", [
        session.id,
      ]);
      const staleIds = files.rows.map((file) => file.id).filter((id) => !candidateIds.has(id));
      if (staleIds.length > 0) {
        const results = await deleteFilesByIds({ fileIds: staleIds, reason: "aborted" });
        filesFound += staleIds.length;
        filesDeleted += results.filter((result) => result.status === "deleted").length;
        filesFailed += results.filter((result) => result.status === "failed").length;
      }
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

    // Only purge an upload after every object has been confirmed deleted and
    // no unresolved deletion job remains. Failed jobs keep their file/object
    // key metadata for the existing retry path.
    const purgeCandidates = await query<{ id: string }>(
      `SELECT s.id
       FROM upload_sessions s
       WHERE s.expires_at <= now()
         AND NOT EXISTS (
           SELECT 1 FROM files f
           WHERE f.upload_session_id = s.id AND f.status <> 'deleted'
         )
         AND NOT EXISTS (
           SELECT 1 FROM deletion_jobs j
           WHERE j.status IN ('pending', 'processing', 'failed')
             AND (j.upload_session_id = s.id OR j.file_id IN (
               SELECT id FROM files WHERE upload_session_id = s.id
             ))
         )
       ORDER BY s.expires_at ASC
       LIMIT $1`,
      [batchSize],
    );
    for (const session of purgeCandidates.rows) {
      try {
        const purged = await purgeExpiredSession(session.id);
        if (!purged) continue;
        sessionsPurged += 1;
        managementTokensRemoved += purged.managementTokens;
        shareLinksRemoved += purged.shareLinks;
        downloadEventsRemoved += purged.downloadEvents;
        deletionJobsRemoved += purged.deletionJobs;
      } catch (error) {
        purgeFailures += 1;
        console.error(
          "[cleanup] upload purge failed",
          session.id,
          error instanceof Error ? error.message : error,
        );
      }
    }

    await query("DELETE FROM rate_limits WHERE reset_at < now() - interval '1 day'");

    // Retention cleanup for records not owned by an expired upload. Audit logs
    // and failed deletion jobs are intentionally preserved.
    const oldEvents = await query(
      "DELETE FROM download_events WHERE created_at < now() - interval '90 days'",
    );
    downloadEventsRemoved += oldEvents.rowCount ?? 0;

    const oldJobs = await query(
      "DELETE FROM deletion_jobs WHERE status = 'completed' AND completed_at < now() - interval '30 days'",
    );
    deletionJobsRemoved += oldJobs.rowCount ?? 0;

    const oldRuns = await query(
      "DELETE FROM cleanup_runs WHERE status IN ('completed', 'partial') AND started_at < now() - interval '30 days'",
    );
    cleanupRunsRemoved = oldRuns.rowCount ?? 0;

    const status = filesFailed > 0 || purgeFailures > 0 ? "partial" : "completed";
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
        JSON.stringify({
          sessionsExpired,
          staleSessionsCleaned,
          sessionsPurged,
          purgeFailures,
          managementTokensRemoved,
          shareLinksRemoved,
          downloadEventsRemoved,
          deletionJobsRemoved,
          cleanupRunsRemoved,
        }),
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
      metadata: {
        filesFound,
        filesDeleted,
        filesFailed,
        linksExpired,
        sessionsExpired,
        staleSessionsCleaned,
        sessionsPurged,
        purgeFailures,
        managementTokensRemoved,
        shareLinksRemoved,
        downloadEventsRemoved,
        deletionJobsRemoved,
        cleanupRunsRemoved,
      },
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
      sessionsPurged,
      purgeFailures,
      managementTokensRemoved,
      shareLinksRemoved,
      downloadEventsRemoved,
      deletionJobsRemoved,
      cleanupRunsRemoved,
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
      sessionsPurged,
      purgeFailures,
      managementTokensRemoved,
      shareLinksRemoved,
      downloadEventsRemoved,
      deletionJobsRemoved,
      cleanupRunsRemoved,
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
  const database = await query<{
    upload_sessions: string;
    files: string;
    collections: string;
    management_tokens: string;
    share_links: string;
    download_events: string;
    deletion_jobs: string;
    audit_logs: string;
  }>(
    `SELECT
       (SELECT count(*) FROM upload_sessions) AS upload_sessions,
       (SELECT count(*) FROM files) AS files,
       (SELECT count(*) FROM collections) AS collections,
       (SELECT count(*) FROM management_tokens) AS management_tokens,
       (SELECT count(*) FROM share_links) AS share_links,
       (SELECT count(*) FROM download_events) AS download_events,
       (SELECT count(*) FROM deletion_jobs) AS deletion_jobs,
       (SELECT count(*) FROM audit_logs) AS audit_logs`,
  );
  return {
    database: {
      uploadSessions: Number(database.rows[0].upload_sessions),
      files: Number(database.rows[0].files),
      collections: Number(database.rows[0].collections),
      managementTokens: Number(database.rows[0].management_tokens),
      shareLinks: Number(database.rows[0].share_links),
      downloadEvents: Number(database.rows[0].download_events),
      deletionJobs: Number(database.rows[0].deletion_jobs),
      auditLogs: Number(database.rows[0].audit_logs),
    },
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

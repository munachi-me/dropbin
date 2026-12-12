import { query } from "@/lib/db";
import { getObjectStorageUsage } from "@/lib/services/storage-usage";

export interface DashboardData {
  stats: {
    totalUploads: number;
    activeFiles: number;
    deletedFiles: number;
    expiredFiles: number;
    activeCollections: number;
    totalDownloads: number;
    storageUsed: number;
    storageObjects: number;
    storageAvailable: boolean;
    storageCheckedAt: string;
    pendingDeletions: number;
    failedDeletions: number;
    activePlans: number;
    administrators: number;
  };
  trend: Array<{ date: string; uploads: number; files: number; downloads: number }>;
  recentUploads: Array<{
    id: string;
    mode: string;
    collectionName: string | null;
    planName: string | null;
    fileCount: number;
    totalBytes: number;
    completedAt: string | null;
    expiresAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    actor: string;
    adminUsername: string | null;
    targetType: string | null;
    targetId: string | null;
    createdAt: string;
  }>;
  cleanup: {
    lastRunAt: string | null;
    lastRunStatus: string | null;
    filesDeleted: number;
    filesFailed: number;
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const stats = await query<Record<string, string>>(
    `SELECT
       (SELECT count(*) FROM upload_sessions WHERE completed_at IS NOT NULL) AS total_uploads,
       (SELECT count(*) FROM files WHERE status = 'active' AND expires_at > now()) AS active_files,
       (SELECT count(*) FROM files WHERE status = 'deleted') AS deleted_files,
       (SELECT count(*) FROM files WHERE status = 'expired' OR (status = 'active' AND expires_at <= now())) AS expired_files,
       (SELECT count(*) FROM collections c WHERE c.deleted_at IS NULL AND EXISTS (
          SELECT 1 FROM files f WHERE f.collection_id = c.id AND f.status = 'active' AND f.expires_at > now()
       )) AS active_collections,
       (SELECT count(*) FROM download_events) AS total_downloads,
       (SELECT COALESCE(sum(size_bytes), 0) FROM files WHERE status = 'active' AND expires_at > now()) AS storage_used,
       (SELECT count(*) FROM deletion_jobs WHERE status IN ('pending', 'processing')) AS pending_deletions,
       (SELECT count(*) FROM deletion_jobs WHERE status = 'failed') AS failed_deletions,
       (SELECT count(*) FROM plans WHERE is_active = true) AS active_plans,
       (SELECT count(*) FROM admins WHERE status = 'active') AS administrators`,
  );
  const row = stats.rows[0];
  const storage = await getObjectStorageUsage();

  const trend = await query<{ day: string; uploads: string; files: string; downloads: string }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       (SELECT count(*) FROM upload_sessions s WHERE s.completed_at >= d.day AND s.completed_at < d.day + interval '1 day') AS uploads,
       (SELECT COALESCE(sum(s.file_count), 0) FROM upload_sessions s WHERE s.completed_at >= d.day AND s.completed_at < d.day + interval '1 day') AS files,
       (SELECT count(*) FROM download_events e WHERE e.created_at >= d.day AND e.created_at < d.day + interval '1 day') AS downloads
     FROM (SELECT generate_series(current_date - interval '13 days', current_date, interval '1 day') AS day) d
     ORDER BY d.day`,
  );

  const recentUploads = await query<{
    id: string;
    mode: string;
    collection_name: string | null;
    plan_name: string | null;
    file_count: number;
    total_bytes: string;
    completed_at: Date | null;
    expires_at: Date;
  }>(
    `SELECT s.id, s.mode, c.name AS collection_name, p.name AS plan_name,
       s.file_count, s.total_bytes, s.completed_at, s.expires_at
     FROM upload_sessions s
     LEFT JOIN collections c ON c.upload_session_id = s.id
     LEFT JOIN plans p ON p.id = s.plan_id
     WHERE s.completed_at IS NOT NULL
     ORDER BY s.completed_at DESC LIMIT 8`,
  );

  const recentActivity = await query<{
    id: string;
    action: string;
    actor: string;
    username: string | null;
    target_type: string | null;
    target_id: string | null;
    created_at: Date;
  }>(
    `SELECT a.id, a.action, a.actor, ad.username, a.target_type, a.target_id, a.created_at
     FROM audit_logs a LEFT JOIN admins ad ON ad.id = a.admin_id
     ORDER BY a.created_at DESC LIMIT 10`,
  );

  const cleanup = await query<{
    status: string;
    files_deleted: number;
    files_failed: number;
    started_at: Date;
  }>(
    `SELECT status, files_deleted, files_failed, started_at FROM cleanup_runs
     ORDER BY started_at DESC LIMIT 1`,
  );

  return {
    stats: {
      totalUploads: Number(row.total_uploads),
      activeFiles: Number(row.active_files),
      deletedFiles: Number(row.deleted_files),
      expiredFiles: Number(row.expired_files),
      activeCollections: Number(row.active_collections),
      totalDownloads: Number(row.total_downloads),
      storageUsed: storage.available ? storage.bytes : Number(row.storage_used),
      storageObjects: storage.available ? storage.objects : 0,
      storageAvailable: storage.available,
      storageCheckedAt: storage.checkedAt,
      pendingDeletions: Number(row.pending_deletions),
      failedDeletions: Number(row.failed_deletions),
      activePlans: Number(row.active_plans),
      administrators: Number(row.administrators),
    },
    trend: trend.rows.map((entry) => ({
      date: entry.day,
      uploads: Number(entry.uploads),
      files: Number(entry.files),
      downloads: Number(entry.downloads),
    })),
    recentUploads: recentUploads.rows.map((upload) => ({
      id: upload.id,
      mode: upload.mode,
      collectionName: upload.collection_name,
      planName: upload.plan_name,
      fileCount: upload.file_count,
      totalBytes: Number(upload.total_bytes),
      completedAt: upload.completed_at?.toISOString() ?? null,
      expiresAt: upload.expires_at.toISOString(),
    })),
    recentActivity: recentActivity.rows.map((activity) => ({
      id: activity.id,
      action: activity.action,
      actor: activity.actor,
      adminUsername: activity.username,
      targetType: activity.target_type,
      targetId: activity.target_id,
      createdAt: activity.created_at.toISOString(),
    })),
    cleanup: {
      lastRunAt: cleanup.rows[0]?.started_at.toISOString() ?? null,
      lastRunStatus: cleanup.rows[0]?.status ?? null,
      filesDeleted: cleanup.rows[0]?.files_deleted ?? 0,
      filesFailed: cleanup.rows[0]?.files_failed ?? 0,
    },
  };
}

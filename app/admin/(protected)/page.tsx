import Link from "next/link";
import { ArrowUpRight, Download, Files, FolderOpen, HardDrive, ShieldAlert, Trash2, UploadCloud } from "lucide-react";
import { AdminPageHeader, StatCard, StatusBadge } from "@/components/admin/ui";
import { TrendChart } from "@/components/admin/trend-chart";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getDashboardData } from "@/lib/services/dashboard";
import { formatBytes, formatDate, pluralize } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin dashboard" };

function activityHref(type: string | null, id: string | null): string | null {
  if (!id) return null;
  if (type === "file") return `/admin/files/${id}`;
  if (type === "collection") return `/admin/collections/${id}`;
  if (type === "upload_session") return `/admin/uploads/${id}`;
  return null;
}

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const admin = await requirePageAdmin("dashboard.view");
  const { denied } = await searchParams;
  const data = await getDashboardData();

  return (
    <div className="space-y-7">
      <AdminPageHeader
        title={`Platform overview`}
        eyebrow="Dashboard"
        description={`Live records for ${admin.displayName ?? admin.username}. No synthetic metrics.`}
        actions={
          <Link href="/admin/files" className="btn btn-secondary btn-sm">
            <Files className="size-3.5" />
            Manage files
          </Link>
        }
      />

      {denied ? (
        <div className="flex items-center gap-2 border-l-2 border-warning bg-warning/5 px-3 py-2 text-sm text-warning">
          <ShieldAlert className="size-4" />
          Your role does not include access to that section.
        </div>
      ) : null}

      <section className="grid gap-x-8 gap-y-6 border-y py-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total uploads" value={data.stats.totalUploads} hint="Completed sessions" href="/admin/uploads" />
        <StatCard label="Active files" value={data.stats.activeFiles} hint="Available for download" href="/admin/files?status=active" />
        <StatCard label="Active collections" value={data.stats.activeCollections} hint="With active files" href="/admin/collections" />
        <StatCard label="Total downloads" value={data.stats.totalDownloads} hint="Successful events" href="/admin/downloads" />
        <StatCard
          label="Storage used"
          value={formatBytes(data.stats.storageUsed)}
          hint={
            data.stats.storageAvailable
              ? `${data.stats.storageObjects} objects in the bucket`
              : "Metadata total · bucket unavailable"
          }
          tone={data.stats.storageAvailable ? "default" : "warning"}
        />
        <StatCard label="Expired files" value={data.stats.expiredFiles} tone="warning" hint="Blocked immediately" href="/admin/files?status=expired" />
        <StatCard label="Deleted files" value={data.stats.deletedFiles} hint="Audit records retained" href="/admin/files?status=deleted" />
        <StatCard
          label="Deletion issues"
          value={`${data.stats.pendingDeletions} / ${data.stats.failedDeletions}`}
          tone={data.stats.failedDeletions > 0 ? "danger" : "default"}
          hint="Pending / failed jobs"
          href="/admin/cleanup"
        />
      </section>

      <div className="grid gap-8 xl:grid-cols-[1.5fr_0.9fr]">
        <section>
          <div className="flex items-end justify-between gap-3 border-b pb-2">
            <div>
              <p className="eyebrow">Trend</p>
              <h2 className="mt-1 text-sm font-semibold">Uploads and downloads</h2>
            </div>
            <Link href="/admin/audit" className="text-[11px] text-muted-foreground hover:text-foreground">
              Audit log
            </Link>
          </div>
          <TrendChart data={data.trend} />
        </section>

        <section>
          <div className="flex items-end justify-between gap-3 border-b pb-2">
            <div>
              <p className="eyebrow">Cleanup</p>
              <h2 className="mt-1 text-sm font-semibold">Object deletion</h2>
            </div>
            <Link href="/admin/cleanup" className="text-[11px] text-muted-foreground hover:text-foreground">
              Open
            </Link>
          </div>
          <dl className="divide-y text-sm">
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Last run</dt>
              <dd className="text-right font-medium">{data.cleanup.lastRunAt ? formatDate(data.cleanup.lastRunAt) : "Never"}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Status</dt>
              <dd>{data.cleanup.lastRunStatus ? <StatusBadge status={data.cleanup.lastRunStatus} /> : <span className="text-xs text-muted-foreground">No run</span>}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Objects deleted</dt>
              <dd className="mono font-medium">{data.cleanup.filesDeleted}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Failed</dt>
              <dd className={data.cleanup.filesFailed > 0 ? "mono font-medium text-destructive" : "mono font-medium"}>{data.cleanup.filesFailed}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Administrators</dt>
              <dd className="font-medium">{pluralize(data.stats.administrators, "active")}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-muted-foreground">Active plans</dt>
              <dd className="font-medium">{data.stats.activePlans}</dd>
            </div>
          </dl>
          <Link href="/admin/cleanup" className="btn btn-secondary mt-4 w-full">
            <Trash2 className="size-4" />
            Cleanup monitoring
          </Link>
        </section>
      </div>

      <div className="grid gap-8 xl:grid-cols-2">
        <section>
          <div className="flex items-end justify-between gap-3 border-b pb-2">
            <div>
              <p className="eyebrow">Recent</p>
              <h2 className="mt-1 text-sm font-semibold">Uploads</h2>
            </div>
            <Link href="/admin/uploads" className="text-[11px] text-muted-foreground hover:text-foreground">All uploads</Link>
          </div>
          {data.recentUploads.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No completed uploads yet.</p>
          ) : (
            <ul className="divide-y">
              {data.recentUploads.map((upload) => (
                <li key={upload.id}>
                  <Link href={`/admin/uploads/${upload.id}`} className="flex items-center gap-3 py-3 hover:bg-muted/20">
                    <span className="file-glyph mono text-[9px]">{upload.mode === "collection" ? "ZIP" : "FILE"}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{upload.collectionName ?? `${upload.fileCount}-file upload`}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {pluralize(upload.fileCount, "file")} · {formatBytes(upload.totalBytes)} · {upload.planName ?? "Default plan"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-[11px] text-muted-foreground">
                      <p>{upload.completedAt ? formatDate(upload.completedAt) : "Pending"}</p>
                      <p>Expires {formatDate(upload.expiresAt)}</p>
                    </div>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <div className="flex items-end justify-between gap-3 border-b pb-2">
            <div>
              <p className="eyebrow">Recent</p>
              <h2 className="mt-1 text-sm font-semibold">Activity</h2>
            </div>
            <Link href="/admin/audit" className="text-[11px] text-muted-foreground hover:text-foreground">Audit log</Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No activity recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {data.recentActivity.map((activity) => {
                const href = activityHref(activity.targetType, activity.targetId);
                const content = (
                  <div className="flex items-start gap-3 py-3">
                    <span className="mono mt-0.5 w-16 shrink-0 text-[9px] text-muted-foreground">
                      {activity.action.split(".")[0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{activity.action.replace(/[._]/g, " ")}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {activity.adminUsername ?? activity.actor} · {formatDate(activity.createdAt)}
                      </p>
                    </div>
                    {href ? <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" /> : null}
                  </div>
                );
                return (
                  <li key={activity.id}>
                    {href ? <Link href={href} className="block hover:bg-muted/20">{content}</Link> : content}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="grid gap-4 border-t pt-5 text-[11px] text-muted-foreground sm:grid-cols-4">
        <p className="flex items-center gap-2"><UploadCloud className="size-3.5" />{data.stats.totalUploads} uploads</p>
        <p className="flex items-center gap-2"><FolderOpen className="size-3.5" />{data.stats.activeCollections} collections</p>
        <p className="flex items-center gap-2"><HardDrive className="size-3.5" />{formatBytes(data.stats.storageUsed)} stored</p>
        <p className="flex items-center gap-2"><Download className="size-3.5" />{data.stats.totalDownloads} downloads</p>
      </section>
    </div>
  );
}

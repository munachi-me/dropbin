import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  FileClock,
  Files,
  FolderOpen,
  HardDrive,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Users,
} from "lucide-react";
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
    <div className="space-y-6">
      <AdminPageHeader
        title={`Welcome back, ${admin.displayName ?? admin.username}`}
        description="Live platform activity from DropBin's application records."
        actions={
          <Link href="/admin/files" className="btn btn-secondary btn-sm">
            <Files className="size-3.5" />
            Manage files
          </Link>
        }
      />

      {denied ? (
        <div className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning/5 p-3 text-sm text-warning">
          <ShieldAlert className="size-4" />
          Your role does not include access to that section.
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total uploads" value={data.stats.totalUploads} icon={<UploadCloud className="size-4" />} hint="Completed upload sessions" href="/admin/uploads" />
        <StatCard label="Active files" value={data.stats.activeFiles} icon={<Files className="size-4" />} hint="Available for download" href="/admin/files?status=active" />
        <StatCard label="Active collections" value={data.stats.activeCollections} icon={<FolderOpen className="size-4" />} hint="With at least one active file" href="/admin/collections" />
        <StatCard label="Total downloads" value={data.stats.totalDownloads} icon={<Download className="size-4" />} hint="Recorded successful downloads" />
        <StatCard label="Storage used" value={formatBytes(data.stats.storageUsed)} icon={<HardDrive className="size-4" />} hint="Active file objects" />
        <StatCard label="Expired files" value={data.stats.expiredFiles} icon={<FileClock className="size-4" />} tone="warning" hint="Blocked from download immediately" href="/admin/files?status=expired" />
        <StatCard label="Deleted files" value={data.stats.deletedFiles} icon={<Trash2 className="size-4" />} hint="Retained as audit records" href="/admin/files?status=deleted" />
        <StatCard
          label="Deletion issues"
          value={`${data.stats.pendingDeletions} / ${data.stats.failedDeletions}`}
          icon={<AlertTriangle className="size-4" />}
          tone={data.stats.failedDeletions > 0 ? "danger" : "default"}
          hint="Pending / failed cleanup jobs"
          href="/admin/cleanup"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <section className="card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Upload and download trends</h2>
              <p className="text-xs text-muted-foreground">Completed uploads and successful downloads per day.</p>
            </div>
            <Link href="/admin/audit" className="link text-xs">
              View audit
            </Link>
          </div>
          <TrendChart data={data.trend} />
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-semibold">Cleanup status</h2>
          <p className="text-xs text-muted-foreground">Automatic expiration and object removal.</p>
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="text-xs text-muted-foreground">Last run</p>
                <p className="text-sm font-medium">{data.cleanup.lastRunAt ? formatDate(data.cleanup.lastRunAt) : "Never"}</p>
              </div>
              {data.cleanup.lastRunStatus ? <StatusBadge status={data.cleanup.lastRunStatus} /> : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Objects deleted</p>
                <p className="mt-1 text-lg font-semibold">{data.cleanup.filesDeleted}</p>
              </div>
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Failed</p>
                <p className="mt-1 text-lg font-semibold">{data.cleanup.filesFailed}</p>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{pluralize(data.stats.administrators, "active administrator")}</span>
              <span>{pluralize(data.stats.activePlans, "active plan")}</span>
            </div>
            <Link href="/admin/cleanup" className="btn btn-secondary w-full">
              <Trash2 className="size-4" />
              Open cleanup
            </Link>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Recent uploads</h2>
            <Link href="/admin/uploads" className="link text-xs">
              All uploads
            </Link>
          </div>
          {data.recentUploads.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No completed uploads yet.</p>
          ) : (
            <ul className="divide-y">
              {data.recentUploads.map((upload) => (
                <li key={upload.id}>
                  <Link href={`/admin/uploads/${upload.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/30">
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                      <UploadCloud className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{upload.collectionName ?? `${upload.fileCount}-file upload`}</p>
                      <p className="text-xs text-muted-foreground">
                        {pluralize(upload.fileCount, "file")} · {formatBytes(upload.totalBytes)} · {upload.planName ?? "Default plan"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-xs text-muted-foreground">{upload.completedAt ? formatDate(upload.completedAt) : "Pending"}</p>
                      <p className="text-[11px] text-muted-foreground">Expires {formatDate(upload.expiresAt)}</p>
                    </div>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Recent activity</h2>
            <Link href="/admin/audit" className="link text-xs">
              Audit log
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No activity recorded yet.</p>
          ) : (
            <ul className="divide-y">
              {data.recentActivity.map((activity) => {
                const href = activityHref(activity.targetType, activity.targetId);
                const content = (
                  <div className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                      <Users className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{activity.action.replace(/[._]/g, " ")}</p>
                      <p className="text-xs text-muted-foreground">
                        {activity.adminUsername ?? activity.actor} · {formatDate(activity.createdAt)}
                      </p>
                    </div>
                    {href ? <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-muted-foreground" /> : null}
                  </div>
                );
                return (
                  <li key={activity.id}>
                    {href ? (
                      <Link href={href} className="block hover:bg-muted/30">
                        {content}
                      </Link>
                    ) : (
                      content
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

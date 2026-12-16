import { AlertTriangle, CheckCircle2, Clock3, HardDrive, Trash2 } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { CleanupActions, RetryJobButton } from "@/components/admin/cleanup-actions";
import { AdminPageHeader, EmptyState, StatCard, StatusBadge } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getCleanupOverview } from "@/lib/services/cleanup";
import { getClearCounts } from "@/lib/services/records";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cleanup" };

export default async function AdminCleanupPage() {
  const admin = await requirePageAdmin("cleanup.view");
  const [overview, jobCounts, runCounts] = await Promise.all([
    getCleanupOverview(),
    getClearCounts("deletion_jobs"),
    getClearCounts("cleanup_runs"),
  ]);
  const canRun = admin.permissions.includes("cleanup.run");
  const canClear = admin.permissions.includes("records.clear");

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Cleanup and deletion recovery"
        description="Expired files are blocked immediately. This page tracks object deletion, failed jobs, and retries."
        actions={<CleanupActions canRun={canRun} />}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Expired awaiting deletion" value={overview.counts.expiredAwaiting} icon={<Clock3 className="size-4" />} tone="warning" />
        <StatCard label="Deletion failed" value={overview.counts.deletionFailed} icon={<AlertTriangle className="size-4" />} tone="danger" />
        <StatCard label="Pending jobs" value={overview.counts.pending} icon={<HardDrive className="size-4" />} />
        <StatCard label="Completed jobs" value={overview.counts.completed} icon={<CheckCircle2 className="size-4" />} tone="success" />
        <StatCard label="Failed jobs" value={overview.counts.failed} icon={<Trash2 className="size-4" />} tone="danger" />
      </div>

      <section className="border p-5">
        <h2 className="text-sm font-semibold">Last cleanup run</h2>
        {overview.lastRun ? (
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <p className="mt-1"><StatusBadge status={overview.lastRun.status} /></p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Triggered by</p>
              <p className="mt-1 capitalize">{overview.lastRun.triggeredBy}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Found / deleted / failed</p>
              <p className="mt-1">
                {overview.lastRun.filesFound} / {overview.lastRun.filesDeleted} / {overview.lastRun.filesFailed}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Started</p>
              <p className="mt-1">{formatDate(overview.lastRun.startedAt)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Finished</p>
              <p className="mt-1">{overview.lastRun.finishedAt ? formatDate(overview.lastRun.finishedAt) : "Running"}</p>
            </div>
            {overview.lastRun.error ? (
              <div className="sm:col-span-2 lg:col-span-5">
                <p className="text-xs text-muted-foreground">Error</p>
                <p className="mt-1 rounded-[3px] border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{overview.lastRun.error}</p>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No cleanup run has been recorded yet.</p>
        )}
      </section>

      <section className="border p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Database records</h2>
            <p className="text-xs text-muted-foreground">Live row counts from PostgreSQL. File bytes are never stored here.</p>
          </div>
          <p className="mono text-[10px] text-muted-foreground">audit logs are retained</p>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 lg:grid-cols-8">
          {[
            ["Uploads", overview.database.uploadSessions],
            ["Files", overview.database.files],
            ["Collections", overview.database.collections],
            ["Mgmt tokens", overview.database.managementTokens],
            ["Share links", overview.database.shareLinks],
            ["Download events", overview.database.downloadEvents],
            ["Deletion jobs", overview.database.deletionJobs],
            ["Audit logs", overview.database.auditLogs],
          ].map(([label, value]) => (
            <div key={label} className="border-l-2 border-border pl-2.5">
              <dt className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{label}</dt>
              <dd className="mono mt-1 text-base font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border overflow-hidden">
        <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Failed deletion jobs</h2>
            <p className="text-xs text-muted-foreground">Metadata is retained so storage deletion can be retried safely.</p>
          </div>
          <ClearRecordsButton
            endpoint="/api/admin/cleanup/deletion-jobs/clear"
            recordLabel="deletion jobs"
            description="Only completed deletion jobs are cleared. Pending, processing and failed jobs remain, including their object keys and error details, so failed storage deletions can still be retried."
            scopes={["all"]}
            counts={{ filtered: jobCounts.eligible, all: jobCounts.eligible }}
            canClear={canClear}
          />
        </div>
        {overview.failedJobs.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<CheckCircle2 className="size-5" />} title="No failed deletions" description="All recorded deletion jobs have completed." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">File</th>
                  <th className="px-4 py-2 font-medium">Reason</th>
                  <th className="px-4 py-2 font-medium">Attempts</th>
                  <th className="px-4 py-2 font-medium">Last error</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {overview.failedJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="max-w-[260px] px-4 py-3">
                      <p className="truncate font-medium">{job.fileName ?? "Unknown file"}</p>
                      <p className="mono truncate text-[11px] text-muted-foreground">{job.objectKey}</p>
                    </td>
                    <td className="px-4 py-3 text-xs capitalize">{job.reason.replace(/_/g, " ")}</td>
                    <td className="px-4 py-3 text-xs">{job.attempts}</td>
                    <td className="max-w-[320px] px-4 py-3 text-xs text-destructive">{job.lastError ?? "Unknown error"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(job.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {canRun ? <RetryJobButton jobId={job.id} /> : <span className="text-xs text-muted-foreground">Read-only</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="border overflow-hidden">
        <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Recent cleanup runs</h2>
            <p className="text-xs text-muted-foreground">Finished cleanup history. Audit entries are not removed by this action.</p>
          </div>
          <ClearRecordsButton
            endpoint="/api/admin/cleanup/runs/clear"
            recordLabel="cleanup runs"
            description="Only completed, partial or failed cleanup runs that have finished are cleared. A currently running cleanup is retained."
            scopes={["all"]}
            counts={{ filtered: runCounts.eligible, all: runCounts.eligible }}
            canClear={canClear}
          />
        </div>
        {overview.recentRuns.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground">No runs recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Started</th>
                  <th className="px-4 py-2 font-medium">Trigger</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Found</th>
                  <th className="px-4 py-2 font-medium">Deleted</th>
                  <th className="px-4 py-2 font-medium">Failed</th>
                  <th className="px-4 py-2 font-medium">Finished</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {overview.recentRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">{formatDate(run.startedAt)}</td>
                    <td className="px-4 py-2 text-xs capitalize">{run.triggeredBy}</td>
                    <td className="px-4 py-2"><StatusBadge status={run.status} /></td>
                    <td className="px-4 py-2 text-xs">{run.filesFound}</td>
                    <td className="px-4 py-2 text-xs">{run.filesDeleted}</td>
                    <td className="px-4 py-2 text-xs">{run.filesFailed}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-xs">{run.finishedAt ? formatDate(run.finishedAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

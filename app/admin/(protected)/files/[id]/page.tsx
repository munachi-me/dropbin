import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, ExternalLink, FileText, Link2 } from "lucide-react";
import { AdminFileActions } from "@/components/admin/admin-file-actions";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, StatusBadge } from "@/components/admin/ui";
import { AdminRevokeButton } from "@/components/admin/admin-revoke-button";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getFileDetail } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";
import { ApiError } from "@/lib/errors";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "File detail" };

export default async function AdminFileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePageAdmin("files.view");
  const { id } = await params;
  let detail;
  try {
    detail = await getFileDetail(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { file, links, deletionJobs, downloads, session } = detail;
  const canDelete = admin.permissions.includes("files.delete");
  const canRevoke = admin.permissions.includes("links.revoke");
  const canRetry = admin.permissions.includes("cleanup.run");
  const clearCounts = await getClearCounts("files", { q: file.id });
  const selectedForClear = file.displayStatus === "deleted" ? [file.id] : [];

  return (
    <div className="space-y-5">
      <Link href="/admin/files" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Back to files
      </Link>
      <AdminPageHeader
        title={file.name}
        description={`${file.mimeType} · ${formatBytes(file.sizeBytes)} · uploaded ${formatDate(file.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminFileActions
              fileId={file.id}
              fileName={file.name}
              deletionFailed={file.displayStatus === "deletion_failed" || file.deletionJobStatus === "failed"}
              canDelete={canDelete}
              canRetry={canRetry}
            />
            <ClearRecordsButton
              endpoint="/api/admin/files/clear"
              recordLabel="file record"
              description="Only a file whose storage object is confirmed deleted, with no unresolved deletion job and no live share link, can be cleared. This removes metadata only; it never deletes a storage object."
              selectedIds={selectedForClear}
              counts={{ selected: selectedForClear.length, filtered: clearCounts.eligible, all: clearCounts.eligible }}
              canClear={admin.permissions.includes("records.clear")}
              redirectTo="/admin/files"
            />
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="border p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <FileText className="size-4 text-muted-foreground" />
              File details
            </h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="mt-1"><StatusBadge status={file.displayStatus} /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Downloads</dt>
                <dd className="mt-1 font-medium">{file.downloadCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Expires</dt>
                <dd className="mt-1 font-medium">{formatDate(file.expiresAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Deleted</dt>
                <dd className="mt-1 font-medium">{file.deletedAt ? formatDate(file.deletedAt) : "Not deleted"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Upload session</dt>
                <dd className="mt-1">
                  <Link href={`/admin/uploads/${file.sessionId}`} className="link mono text-xs">
                    {file.sessionId}
                  </Link>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Collection</dt>
                <dd className="mt-1">
                  {file.collectionId ? (
                    <Link href={`/admin/collections/${file.collectionId}`} className="link">
                      {file.collectionName ?? "Collection"}
                    </Link>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Object key</dt>
                <dd className="mono mt-1 break-all rounded-[3px] bg-muted/50 p-2 text-[11px]">{file.id}</dd>
              </div>
              {file.deletionError ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Last deletion error</dt>
                  <dd className="mt-1 rounded-[3px] border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">{file.deletionError}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Link2 className="size-4 text-muted-foreground" />
                Share links
              </h2>
            </div>
            {links.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No share links are associated with this file.</p>
            ) : (
              <ul className="divide-y">
                {links.map((link) => (
                  <li key={link.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="badge badge-muted">{link.kind}</span>
                        <StatusBadge status={link.status} />
                      </div>
                      <input readOnly value={link.url} className="input mono mt-2 text-[11px]" />
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Expires {formatDate(link.expiresAt)} ·{" "}
                        {link.downloadLimit === null ? `${link.downloadCount} downloads` : `${link.downloadCount} of ${link.downloadLimit} used`}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Link href={link.url} target="_blank" className="btn btn-secondary btn-sm">
                        <ExternalLink className="size-3.5" />
                        Open
                      </Link>
                      {link.status === "active" ? <AdminRevokeButton linkId={link.id} canRevoke={canRevoke} /> : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Recent downloads</h2>
            </div>
            {downloads.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No downloads recorded for this file.</p>
            ) : (
              <ul className="divide-y">
                {downloads.map((download) => (
                  <li key={download.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <Download className="size-3.5" />
                      {download.kind} download
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatBytes(download.bytes)} · {formatDate(download.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="border p-5">
            <h2 className="text-sm font-semibold">Upload session</h2>
            {session ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Mode</dt>
                  <dd className="capitalize">{session.mode}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd><StatusBadge status={session.status} /></dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Created</dt>
                  <dd>{formatDate(session.createdAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Public expiry</dt>
                  <dd>{formatDate(session.expiresAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Management expiry</dt>
                  <dd>{formatDate(session.managementExpiresAt)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Plan</dt>
                  <dd>{session.planName ?? "Default"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">IP recorded</dt>
                  <dd>{session.hasIp ? "Hash only" : "No"}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">Session record not found.</p>
            )}
          </section>

          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Deletion jobs</h2>
            </div>
            {deletionJobs.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No deletion jobs recorded.</p>
            ) : (
              <ul className="divide-y">
                {deletionJobs.map((job) => (
                  <li key={job.id} className="px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="capitalize">{job.reason.replace(/_/g, " ")}</span>
                      <StatusBadge status={job.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {job.attempts} attempt{job.attempts === 1 ? "" : "s"} · {formatDate(job.createdAt)}
                    </p>
                    {job.lastError ? <p className="mt-1 text-xs text-destructive">{job.lastError}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

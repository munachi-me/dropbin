import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FolderOpen, Link2 } from "lucide-react";
import { AdminUploadActions } from "@/components/admin/admin-upload-actions";
import { AdminFilesTable } from "@/components/admin/admin-files-table";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, StatusBadge } from "@/components/admin/ui";
import { AdminRevokeButton } from "@/components/admin/admin-revoke-button";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getUploadDetail } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";
import { ApiError } from "@/lib/errors";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Upload detail" };

export default async function AdminUploadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePageAdmin("uploads.view");
  const { id } = await params;
  let detail;
  try {
    detail = await getUploadDetail(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { upload, files, links } = detail;
  const canDelete = admin.permissions.includes("files.delete");
  const canRevoke = admin.permissions.includes("links.revoke");
  const clearCounts = await getClearCounts("uploads", { q: upload.id });
  const selectedForClear = upload.status === "expired" || upload.status === "deleted" ? [upload.id] : [];

  return (
    <div className="space-y-5">
      <Link href="/admin/uploads" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Back to uploads
      </Link>
      <AdminPageHeader
        title={upload.collectionName ?? `${upload.fileCount}-file upload`}
        description={`${upload.mode} upload · ${upload.fileCount} files · ${formatBytes(upload.totalBytes)} · created ${formatDate(upload.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminUploadActions
              uploadId={upload.id}
              label={upload.collectionName ?? `${upload.fileCount}-file upload`}
              canDelete={canDelete}
            />
            <ClearRecordsButton
              endpoint="/api/admin/uploads/clear"
              recordLabel="upload record"
              description="Only an expired or deleted session with no retained files, unresolved deletion jobs or live links can be cleared. The action removes the session's completed links, management tokens, download events and completed jobs, but never a storage object."
              selectedIds={selectedForClear}
              counts={{ selected: selectedForClear.length, filtered: clearCounts.eligible, all: clearCounts.eligible }}
              canClear={admin.permissions.includes("records.clear")}
              redirectTo="/admin/uploads"
            />
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Files</h2>
            </div>
            {files.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">This upload has no files.</p>
            ) : (
              <AdminFilesTable
                files={files}
                canDelete={admin.permissions.includes("files.delete")}
                canRetry={admin.permissions.includes("cleanup.run")}
              />
            )}
          </section>

          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Link2 className="size-4 text-muted-foreground" />
                Public links
              </h2>
            </div>
            {links.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No share links for this upload.</p>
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
        </div>

        <aside className="space-y-5">
          <section className="border p-5">
            <h2 className="text-sm font-semibold">Upload restrictions</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Status</dt>
                <dd><StatusBadge status={upload.status} /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Mode</dt>
                <dd className="capitalize">{upload.mode}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Plan</dt>
                <dd>{upload.planName ?? "Default"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Collection</dt>
                <dd>
                  {upload.collectionId ? (
                    <Link href={`/admin/collections/${upload.collectionId}`} className="link">
                      {upload.collectionName}
                    </Link>
                  ) : (
                    "None"
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Created</dt>
                <dd>{formatDate(upload.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Completed</dt>
                <dd>{upload.completedAt ? formatDate(upload.completedAt) : "Not completed"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Public expiry</dt>
                <dd>{formatDate(upload.expiresAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Management expiry</dt>
                <dd>{formatDate(upload.managementExpiresAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Password</dt>
                <dd>{upload.passwordProtected ? "Protected" : "None"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Download limit</dt>
                <dd>{upload.downloadLimit === null ? "Unlimited" : upload.downloadLimit}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Downloads</dt>
                <dd>{upload.downloadCount}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Files</dt>
                <dd>{upload.fileCount} / {upload.maxFiles}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Size</dt>
                <dd>{formatBytes(upload.totalBytes)} / {formatBytes(upload.maxTotalSizeBytes)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Per-file limit</dt>
                <dd>{formatBytes(upload.maxFileSizeBytes)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">IP recorded</dt>
                <dd>{upload.hasIp ? "Hash only" : "No"}</dd>
              </div>
            </dl>
            {upload.userAgent ? (
              <p className="mt-3 break-all rounded-[3px] bg-muted/50 p-2 text-[11px] text-muted-foreground">UA: {upload.userAgent}</p>
            ) : null}
          </section>

          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <FolderOpen className="mt-0.5 size-3.5 shrink-0" />
            Administrators can delete this upload even if the guest lost the management link or it expired.
          </div>
        </aside>
      </div>
    </div>
  );
}

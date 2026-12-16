import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FolderOpen, Link2 } from "lucide-react";
import { AdminCollectionActions } from "@/components/admin/admin-collection-actions";
import { AdminFilesTable } from "@/components/admin/admin-files-table";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, StatusBadge } from "@/components/admin/ui";
import { AdminRevokeButton } from "@/components/admin/admin-revoke-button";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getCollectionDetail } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";
import { ApiError } from "@/lib/errors";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collection detail" };

export default async function AdminCollectionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePageAdmin("collections.view");
  const { id } = await params;
  let detail;
  try {
    detail = await getCollectionDetail(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { collection, files, links } = detail;
  const canDelete = admin.permissions.includes("collections.delete");
  const canRevoke = admin.permissions.includes("links.revoke");
  const clearCounts = await getClearCounts("collections", { q: collection.id, includeDeleted: true });
  const selectedForClear =
    collection.deletedAt || collection.sessionStatus === "expired" || collection.sessionStatus === "deleted"
      ? [collection.id]
      : [];

  return (
    <div className="space-y-5">
      <Link href="/admin/collections" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />
        Back to collections
      </Link>
      <AdminPageHeader
        title={collection.name}
        description={`${collection.fileCount} files · ${formatBytes(collection.totalBytes)} · created ${formatDate(collection.createdAt)}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdminCollectionActions collectionId={collection.id} name={collection.name} canDelete={canDelete} />
            <ClearRecordsButton
              endpoint="/api/admin/collections/clear"
              recordLabel="collection record"
              description="Only a collection from an expired or deleted upload with no retained files, unresolved deletion jobs or live links can be cleared. The upload session and any storage objects are not deleted by this action."
              selectedIds={selectedForClear}
              counts={{ selected: selectedForClear.length, filtered: clearCounts.eligible, all: clearCounts.eligible }}
              canClear={admin.permissions.includes("records.clear")}
              redirectTo="/admin/collections"
            />
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <section className="border overflow-hidden">
            <div className="border-b px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <FolderOpen className="size-4 text-muted-foreground" />
                Files in this collection
              </h2>
            </div>
            {files.length === 0 ? (
              <p className="p-5 text-sm text-muted-foreground">This collection has no files.</p>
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
                Share links
              </h2>
            </div>
            {links.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No share links for this collection.</p>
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
            <h2 className="text-sm font-semibold">Collection and restrictions</h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Session status</dt>
                <dd><StatusBadge status={collection.sessionStatus} /></dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Plan</dt>
                <dd>{collection.planName ?? "Default"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Public expiry</dt>
                <dd>{formatDate(collection.expiresAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Management expiry</dt>
                <dd>{formatDate(collection.managementExpiresAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Password</dt>
                <dd>{collection.passwordProtected ? "Protected" : "None"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Download limit</dt>
                <dd>{collection.downloadLimit === null ? "Unlimited" : collection.downloadLimit}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Max files</dt>
                <dd>{collection.maxFiles}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Max size</dt>
                <dd>{formatBytes(collection.maxTotalSizeBytes)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Upload session</dt>
                <dd>
                  <Link href={`/admin/uploads/${collection.sessionId}`} className="link mono text-[11px]">
                    {collection.sessionId.slice(0, 8)}…
                  </Link>
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
              Admin deletion does not depend on the guest management link or its expiry. Files can be removed individually or as a
              collection.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

import Link from "next/link";
import { FolderOpen, Search } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, EmptyState, Pagination, StatusBadge } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listCollections } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Collections" };

export default async function AdminCollectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; includeDeleted?: string; page?: string }>;
}) {
  const admin = await requirePageAdmin("collections.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const includeDeleted = params.includeDeleted === "1";
  const filters = { q: params.q?.trim() || undefined, includeDeleted };
  const [result, filteredCounts, allCounts] = await Promise.all([
    listCollections({
      search: filters.q,
      includeDeleted,
      page,
      pageSize: 25,
    }),
    getClearCounts("collections", filters),
    getClearCounts("collections"),
  ]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Collections"
        description="Every collection on the platform. Admin actions work independently of guest management-link expiry."
        actions={
          <ClearRecordsButton
            endpoint="/api/admin/collections/clear"
            recordLabel="collection records"
            description="Only collections from expired or deleted uploads with no retained files, no unresolved deletion jobs, and no live links can be cleared. Active uploads, retained files, live links, and failed deletion jobs remain. The upload session and its files are not deleted by clearing a collection record."
            filters={filters}
            counts={{ filtered: filteredCounts.eligible, all: allCounts.eligible }}
            canClear={admin.permissions.includes("records.clear")}
          />
        }
      />

      <form method="get" action="/admin/collections" className="border flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label htmlFor="q" className="label">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="Collection name, collection ID, or upload session ID" className="input pl-9" />
          </div>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-muted-foreground">
          <input type="checkbox" name="includeDeleted" value="1" defaultChecked={includeDeleted} className="size-4 rounded border-input accent-primary" />
          Include deleted
        </label>
        <button type="submit" className="btn btn-primary">
          Apply
        </button>
      </form>

      <section className="border overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Global collection list</h2>
            <p className="text-xs text-muted-foreground">{result.total} matching collections</p>
          </div>
        </div>
        {result.collections.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<FolderOpen className="size-5" />} title="No collections found" description="Try a different search or include deleted collections." />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Collection</th>
                    <th className="px-4 py-2 font-medium">Files</th>
                    <th className="px-4 py-2 font-medium">Size</th>
                    <th className="px-4 py-2 font-medium">Created</th>
                    <th className="px-4 py-2 font-medium">Expires</th>
                    <th className="px-4 py-2 font-medium">Downloads</th>
                    <th className="px-4 py-2 font-medium">Link</th>
                    <th className="px-4 py-2 font-medium">Session</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.collections.map((collection) => (
                    <tr key={collection.id} className="hover:bg-muted/20">
                      <td className="max-w-[260px] px-4 py-3">
                        <Link href={`/admin/collections/${collection.id}`} className="block truncate font-medium hover:text-primary">
                          {collection.name}
                        </Link>
                        <p className="text-[11px] text-muted-foreground">{collection.planName ?? "Default plan"}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">{collection.fileCount}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatBytes(collection.totalBytes)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(collection.createdAt)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(collection.expiresAt)}</td>
                      <td className="px-4 py-3 text-xs">
                        {collection.downloadLimit === null
                          ? collection.downloadCount
                          : `${collection.downloadCount} / ${collection.downloadLimit}`}
                      </td>
                      <td className="px-4 py-3">
                        {collection.linkStatus ? <StatusBadge status={collection.linkStatus} /> : <span className="text-xs text-muted-foreground">None</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Link href={`/admin/uploads/${collection.sessionId}`} className="mono text-[11px] text-muted-foreground hover:text-primary">
                          {collection.sessionId.slice(0, 8)}…
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              basePath="/admin/collections"
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              query={{ q: params.q, includeDeleted: includeDeleted ? "1" : undefined }}
            />
          </>
        )}
      </section>
    </div>
  );
}

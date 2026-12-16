import Link from "next/link";
import { Search, UploadCloud } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, EmptyState, Pagination, StatusBadge } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listUploads } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Uploads" };

export default async function AdminUploadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; mode?: string; page?: string }>;
}) {
  const admin = await requirePageAdmin("uploads.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const status = params.status ?? "all";
  const mode = params.mode ?? "all";
  const filters = { q: params.q?.trim() || undefined, status, mode };
  const [result, filteredCounts, allCounts] = await Promise.all([
    listUploads({
      search: filters.q,
      status,
      mode,
      page,
      pageSize: 25,
    }),
    getClearCounts("uploads", filters),
    getClearCounts("uploads"),
  ]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Uploads"
        description="Upload sessions across the platform, including sessions whose guest management links have expired."
        actions={
          <ClearRecordsButton
            endpoint="/api/admin/uploads/clear"
            recordLabel="upload sessions"
            description="Only expired or deleted sessions whose files are confirmed deleted, whose deletion jobs are resolved, and whose public links are no longer live can be cleared. Active uploads, retained files, live links, failed deletion jobs, and retry metadata remain. Clearing also removes the session's completed links, management tokens and download events; no storage object is deleted by this action."
            filters={filters}
            counts={{ filtered: filteredCounts.eligible, all: allCounts.eligible }}
            canClear={admin.permissions.includes("records.clear")}
          />
        }
      />

      <form method="get" action="/admin/uploads" className="border flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="flex-1 space-y-1.5">
          <label htmlFor="q" className="label">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="Upload session ID or collection name" className="input pl-9" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="status" className="label">
              Status
            </label>
            <select id="status" name="status" defaultValue={status} className="select">
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="deleted">Deleted</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="mode" className="label">
              Mode
            </label>
            <select id="mode" name="mode" defaultValue={mode} className="select">
              <option value="all">All</option>
              <option value="individual">Individual</option>
              <option value="collection">Collection</option>
            </select>
          </div>
        </div>
        <button type="submit" className="btn btn-primary">
          Apply filters
        </button>
      </form>

      <section className="border overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Upload sessions</h2>
            <p className="text-xs text-muted-foreground">{result.total} matching sessions</p>
          </div>
        </div>
        {result.uploads.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<UploadCloud className="size-5" />} title="No uploads found" description="Try a different search or status filter." />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">Session</th>
                    <th className="px-4 py-2 font-medium">Mode</th>
                    <th className="px-4 py-2 font-medium">Files</th>
                    <th className="px-4 py-2 font-medium">Size</th>
                    <th className="px-4 py-2 font-medium">Created</th>
                    <th className="px-4 py-2 font-medium">Public expiry</th>
                    <th className="px-4 py-2 font-medium">Management expiry</th>
                    <th className="px-4 py-2 font-medium">Links</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.uploads.map((upload) => (
                    <tr key={upload.id} className="hover:bg-muted/20">
                      <td className="max-w-[240px] px-4 py-3">
                        <Link href={`/admin/uploads/${upload.id}`} className="block truncate font-medium hover:text-primary">
                          {upload.collectionName ?? `${upload.fileCount}-file upload`}
                        </Link>
                        <p className="mono text-[11px] text-muted-foreground">{upload.id.slice(0, 8)}…</p>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">{upload.mode}</td>
                      <td className="px-4 py-3 text-xs">{upload.fileCount}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatBytes(upload.totalBytes)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(upload.createdAt)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(upload.expiresAt)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(upload.managementExpiresAt)}</td>
                      <td className="px-4 py-3 text-xs">{upload.linkCount}</td>
                      <td className="px-4 py-3"><StatusBadge status={upload.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              basePath="/admin/uploads"
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              query={{ q: params.q, status, mode }}
            />
          </>
        )}
      </section>
    </div>
  );
}

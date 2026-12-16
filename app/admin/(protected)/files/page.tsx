import Link from "next/link";
import { Files, Search } from "lucide-react";
import { AdminFilesTable } from "@/components/admin/admin-files-table";
import { AdminPageHeader, EmptyState, Pagination } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listFiles, type FileKindFilter, type FileStatusFilter } from "@/lib/services/admin-files";
import { getClearCounts } from "@/lib/services/records";

export const dynamic = "force-dynamic";
export const metadata = { title: "Files" };

const STATUSES = new Set(["all", "active", "expired", "deleted", "deletion_failed", "pending", "deleting"]);
const KINDS = new Set(["all", "image", "video", "audio", "pdf", "archive", "document", "other"]);
const SORTS = new Set(["newest", "oldest", "largest", "expiring"]);

export default async function AdminFilesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; kind?: string; sort?: string; page?: string }>;
}) {
  const admin = await requirePageAdmin("files.view");
  const params = await searchParams;
  const status = STATUSES.has(params.status ?? "") ? params.status! : "all";
  const kind = KINDS.has(params.kind ?? "") ? params.kind! : "all";
  const sort = SORTS.has(params.sort ?? "") ? params.sort! : "newest";
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const filters = { q: params.q?.trim() || undefined, status, kind };
  const [result, filteredCounts, allCounts] = await Promise.all([
    listFiles({
      search: filters.q,
      status: status as FileStatusFilter,
      kind: kind as FileKindFilter,
      sort: sort as "newest" | "oldest" | "largest" | "expiring",
      page,
      pageSize: 25,
    }),
    getClearCounts("files", filters),
    getClearCounts("files"),
  ]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Files"
        description="Every file across the platform, regardless of who uploaded it or whether the guest management link still works."
        actions={
          <Link href="/admin/cleanup" className="btn btn-secondary btn-sm">
            Cleanup and retries
          </Link>
        }
      />

      <form method="get" action="/admin/files" className="border flex flex-col gap-3 p-4 lg:flex-row lg:items-end">
        <div className="flex-1 space-y-1.5">
          <label htmlFor="q" className="label">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="File name, file ID, or upload session ID" className="input pl-9" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="status" className="label">
              Status
            </label>
            <select id="status" name="status" defaultValue={status} className="select">
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="pending">Pending</option>
              <option value="deleting">Deleting</option>
              <option value="deletion_failed">Deletion failed</option>
              <option value="deleted">Deleted</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="kind" className="label">
              Type
            </label>
            <select id="kind" name="kind" defaultValue={kind} className="select">
              <option value="all">All</option>
              <option value="image">Images</option>
              <option value="video">Video</option>
              <option value="audio">Audio</option>
              <option value="pdf">PDF</option>
              <option value="archive">Archives</option>
              <option value="document">Documents</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sort" className="label">
              Sort
            </label>
            <select id="sort" name="sort" defaultValue={sort} className="select">
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="largest">Largest</option>
              <option value="expiring">Expiring soon</option>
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
            <h2 className="text-sm font-semibold">Global file list</h2>
            <p className="text-xs text-muted-foreground">{result.total} matching files</p>
          </div>
        </div>
        {result.files.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Files className="size-5" />}
              title="No files match these filters"
              description="Clear the search or choose a different status."
              action={
                <Link href="/admin/files" className="btn btn-secondary btn-sm">
                  Clear filters
                </Link>
              }
            />
          </div>
        ) : (
          <>
            <AdminFilesTable
              files={result.files}
              canDelete={admin.permissions.includes("files.delete")}
              canRetry={admin.permissions.includes("cleanup.run")}
              canClear={admin.permissions.includes("records.clear")}
              clearFilters={filters}
              clearFilteredCount={filteredCounts.eligible}
              clearAllCount={allCounts.eligible}
            />
            <Pagination
              basePath="/admin/files"
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              query={{ q: params.q, status, kind, sort }}
            />
          </>
        )}
      </section>
    </div>
  );
}

import Link from "next/link";
import { Download, Search } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, EmptyState, Pagination, StatusBadge } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listDownloads, type DownloadKindFilter } from "@/lib/services/downloads";
import { getClearCounts } from "@/lib/services/records";
import { formatBytes, formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Downloads" };

const KINDS = new Set(["all", "file", "collection"]);

export default async function AdminDownloadsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; kind?: string; page?: string }>;
}) {
  const admin = await requirePageAdmin("analytics.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const kind = KINDS.has(params.kind ?? "") ? params.kind! : "all";
  const filters = { q: params.q?.trim() || undefined, kind };
  const [result, filteredCounts, allCounts] = await Promise.all([
    listDownloads({
      search: filters.q,
      kind: kind as DownloadKindFilter,
      page,
      pageSize: 25,
    }),
    getClearCounts("downloads", filters),
    getClearCounts("downloads"),
  ]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Downloads"
        description="Successful download events across the platform. Counters used to enforce download limits are stored separately and are not reset by clearing history."
        actions={
          <ClearRecordsButton
            endpoint="/api/admin/downloads/clear"
            recordLabel="download events"
            description="Clearing removes download-history rows only. Files, share links, upload sessions and storage objects are not deleted, and per-link download counters used for limits are not reset."
            filters={filters}
            counts={{ filtered: filteredCounts.eligible, all: allCounts.eligible }}
            canClear={admin.permissions.includes("records.clear")}
          />
        }
      />

      <form method="get" action="/admin/downloads" className="border flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <label htmlFor="q" className="label">
            Search
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="File name, event ID, or upload session ID" className="input pl-9" />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="kind" className="label">
            Type
          </label>
          <select id="kind" name="kind" defaultValue={kind} className="select">
            <option value="all">All</option>
            <option value="file">File</option>
            <option value="collection">Collection</option>
          </select>
        </div>
        <button type="submit" className="btn btn-primary">
          Apply filters
        </button>
      </form>

      <section className="border overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Download history</h2>
            <p className="text-xs text-muted-foreground">{result.total} matching events</p>
          </div>
        </div>
        {result.downloads.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Download className="size-5" />}
              title="No download events found"
              description="Try a different search or type filter."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2 font-medium">When</th>
                    <th className="px-4 py-2 font-medium">Type</th>
                    <th className="px-4 py-2 font-medium">File</th>
                    <th className="px-4 py-2 font-medium">Size</th>
                    <th className="px-4 py-2 font-medium">Upload session</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {result.downloads.map((event) => (
                    <tr key={event.id} className="hover:bg-muted/20">
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(event.createdAt)}</td>
                      <td className="px-4 py-3"><StatusBadge status={event.kind} /></td>
                      <td className="max-w-[280px] px-4 py-3">
                        {event.fileId ? (
                          <Link href={`/admin/files/${event.fileId}`} className="truncate font-medium hover:text-primary">
                            {event.fileName ?? "Unnamed file"}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">Deleted file record</span>
                        )}
                        <p className="mono truncate text-[11px] text-muted-foreground">
                          {event.mimeType ?? event.id.slice(0, 8)}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{formatBytes(event.bytes)}</td>
                      <td className="px-4 py-3">
                        {event.uploadSessionId ? (
                          <Link href={`/admin/uploads/${event.uploadSessionId}`} className="mono text-[11px] text-muted-foreground hover:text-primary">
                            {event.uploadSessionId.slice(0, 8)}…
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              basePath="/admin/downloads"
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              query={{ q: params.q, kind }}
            />
          </>
        )}
      </section>
    </div>
  );
}

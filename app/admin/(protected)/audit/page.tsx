import Link from "next/link";
import { ScrollText, Search } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { AdminPageHeader, EmptyState, Pagination } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { listAudit } from "@/lib/services/audit";
import { getClearCounts } from "@/lib/services/records";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit log" };

function targetHref(type: string | null, id: string | null): string | null {
  if (!id) return null;
  if (type === "file") return `/admin/files/${id}`;
  if (type === "collection") return `/admin/collections/${id}`;
  if (type === "upload_session") return `/admin/uploads/${id}`;
  if (type === "admin") return "/admin/admins";
  return null;
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; adminId?: string; page?: string }>;
}) {
  const admin = await requirePageAdmin("audit.view");
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? 1) || 1);
  const filters = {
    q: params.q?.trim() || undefined,
    action: params.action?.trim() || undefined,
    adminId: params.adminId?.trim() || undefined,
  };
  const [result, filteredCounts, allCounts] = await Promise.all([
    listAudit({
      page,
      pageSize: 30,
      search: filters.q,
      action: filters.action,
      adminId: filters.adminId,
    }),
    getClearCounts("audit", filters),
    getClearCounts("audit"),
  ]);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Audit log"
        description="Server-recorded administrative and guest actions. Private management tokens and passwords are never written to this log."
        actions={
          <ClearRecordsButton
            endpoint="/api/admin/audit/clear"
            recordLabel="audit entries"
            description="Only audit entries older than 90 days are eligible. Administrator, audit, security and clear-records actions are always retained, as are recent entries, so security investigations and essential accountability are preserved."
            filters={filters}
            counts={{ filtered: filteredCounts.eligible, all: allCounts.eligible }}
            canClear={admin.permissions.includes("audit.clear")}
          />
        }
      />

      <form method="get" action="/admin/audit" className="border flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        {params.adminId ? <input type="hidden" name="adminId" value={params.adminId} /> : null}
        <div className="flex-1 space-y-1.5">
          <label htmlFor="q" className="label">Search</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input id="q" name="q" defaultValue={params.q ?? ""} placeholder="Action, target ID, or administrator" className="input pl-9" />
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="action" className="label">Action</label>
          <input id="action" name="action" defaultValue={params.action ?? ""} placeholder="e.g. file.deleted" className="input mono" />
        </div>
        <button type="submit" className="btn btn-primary">Filter</button>
        {params.adminId || params.q || params.action ? (
          <Link href="/admin/audit" className="btn btn-secondary">Clear</Link>
        ) : null}
      </form>

      {params.adminId ? (
        <p className="text-xs text-muted-foreground">
          Showing activity for administrator <span className="mono">{params.adminId}</span>.
        </p>
      ) : null}

      <section className="border overflow-hidden">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">Audit entries</h2>
            <p className="text-xs text-muted-foreground">{result.total} entries</p>
          </div>
        </div>
        {result.entries.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<ScrollText className="size-5" />} title="No audit entries found" description="Try a different search or clear the filters." />
          </div>
        ) : (
          <>
            <ul className="divide-y">
              {result.entries.map((entry) => {
                const href = targetHref(entry.targetType, entry.targetId);
                return (
                  <li key={entry.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{entry.action}</p>
                        <span className="badge badge-muted">{entry.actor}</span>
                        {entry.adminUsername ? <span className="text-xs text-muted-foreground">@{entry.adminUsername}</span> : null}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {entry.targetType ? `${entry.targetType}: ` : ""}
                        {href && entry.targetId ? (
                          <Link href={href} className="mono link">{entry.targetId}</Link>
                        ) : (
                          <span className="mono">{entry.targetId ?? "—"}</span>
                        )}
                      </p>
                      {Object.keys(entry.metadata).length > 0 ? (
                        <pre className="mt-1 max-h-20 overflow-auto rounded bg-muted/40 p-1.5 text-[10px] text-muted-foreground">
                          {JSON.stringify(entry.metadata)}
                        </pre>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-xs text-muted-foreground">{formatDate(entry.createdAt)}</p>
                  </li>
                );
              })}
            </ul>
            <Pagination
              basePath="/admin/audit"
              page={result.page}
              pageSize={result.pageSize}
              total={result.total}
              query={{ q: params.q, action: params.action, adminId: params.adminId }}
            />
          </>
        )}
      </section>
    </div>
  );
}

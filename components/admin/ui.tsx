import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function AdminPageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  href,
  tone = "default",
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  href?: string;
  tone?: "default" | "warning" | "danger" | "success";
}) {
  const content = (
    <div className="card p-4 transition-colors hover:bg-muted/20">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {icon ? (
          <span
            className={cn(
              "grid size-8 place-items-center rounded-lg",
              tone === "warning" && "bg-warning/10 text-warning",
              tone === "danger" && "bg-destructive/10 text-destructive",
              tone === "success" && "bg-success/10 text-success",
              tone === "default" && "bg-muted text-muted-foreground",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
  return href ? <Link href={href}>{content}</Link> : content;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed p-10 text-center">
      {icon ? <div className="mx-auto grid size-11 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</div> : null}
      <h2 className="mt-3 font-medium">{title}</h2>
      {description ? <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "badge-success",
    completed: "badge-success",
    success: "badge-success",
    expired: "badge-warning",
    pending: "badge-warning",
    processing: "badge-warning",
    running: "badge-warning",
    deleting: "badge-warning",
    deletion_failed: "badge-danger",
    failed: "badge-danger",
    deleted: "badge-muted",
    revoked: "badge-muted",
    partial: "badge-warning",
  };
  return <span className={cn("badge", styles[status] ?? "badge-muted")}>{status.replace(/_/g, " ")}</span>;
}

export function Pagination({
  basePath,
  page,
  pageSize,
  total,
  query,
}: {
  basePath: string;
  page: number;
  pageSize: number;
  total: number;
  query?: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  function href(nextPage: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value && key !== "page") params.set(key, value);
    }
    params.set("page", String(nextPage));
    return `${basePath}?${params.toString()}`;
  }

  return (
    <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-muted-foreground">
        Showing {start}–{end} of {total}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className="btn btn-secondary btn-sm">
            <ChevronLeft className="size-3.5" />
            Previous
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm pointer-events-none opacity-50">
            <ChevronLeft className="size-3.5" />
            Previous
          </span>
        )}
        <span className="px-1 text-xs text-muted-foreground">
          Page {page} of {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className="btn btn-secondary btn-sm">
            Next
            <ChevronRight className="size-3.5" />
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm pointer-events-none opacity-50">
            Next
            <ChevronRight className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

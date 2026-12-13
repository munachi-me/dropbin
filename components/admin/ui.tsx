import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function AdminPageHeader({
  title,
  description,
  actions,
  eyebrow = "Operations",
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.04em]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{description}</p> : null}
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
    <div
      className={cn(
        "kpi flex h-full flex-col justify-between py-1.5 transition-colors hover:bg-muted/20",
        tone === "warning" && "border-warning/60",
        tone === "danger" && "border-destructive/60",
        tone === "success" && "border-success/60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="eyebrow">{label}</p>
        {icon ? (
          <span
            className={cn(
              "text-muted-foreground",
              tone === "warning" && "text-warning",
              tone === "danger" && "text-destructive",
              tone === "success" && "text-success",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-[-0.04em]">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
  return href ? <Link href={href} className="block">{content}</Link> : content;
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
    <div className="border border-dashed p-8 text-center sm:p-10">
      {icon ? <div className="mx-auto text-muted-foreground">{icon}</div> : null}
      <h2 className="mt-3 text-sm font-semibold">{title}</h2>
      {description ? <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{description}</p> : null}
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
    <div className="flex flex-col gap-3 border-t px-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-[11px] text-muted-foreground">
        Showing {start}–{end} of {total}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className="btn btn-secondary btn-sm">
            <ChevronLeft className="size-3.5" />
            Previous
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm opacity-40" aria-disabled="true">
            <ChevronLeft className="size-3.5" />
            Previous
          </span>
        )}
        <span className="mono px-1 text-[10px] text-muted-foreground">
          {page} / {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className="btn btn-secondary btn-sm">
            Next
            <ChevronRight className="size-3.5" />
          </Link>
        ) : (
          <span className="btn btn-secondary btn-sm opacity-40" aria-disabled="true">
            Next
            <ChevronRight className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

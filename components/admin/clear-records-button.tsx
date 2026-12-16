"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eraser, Loader2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import type { ClearFilters, ClearScope } from "@/lib/services/records";
import { cn } from "@/lib/utils";

type ClearScopeOption = ClearScope;

interface ClearResponse {
  cleared?: number;
  skipped?: number;
  hasMore?: boolean;
  reasons?: Record<string, number>;
  error?: { message?: string };
}

function hasMeaningfulFilters(filters: ClearFilters | undefined): boolean {
  if (!filters) return false;
  return Boolean(
    filters.q?.trim() ||
      (filters.status && filters.status !== "all") ||
      (filters.mode && filters.mode !== "all") ||
      (filters.kind && filters.kind !== "all") ||
      filters.includeDeleted === true ||
      filters.includeDeleted === "1" ||
      filters.action?.trim() ||
      filters.adminId,
  );
}

function reasonText(reasons: Record<string, number> | undefined): string | undefined {
  if (!reasons) return undefined;
  const entries = Object.entries(reasons).filter(([, count]) => count > 0);
  if (entries.length === 0) return undefined;
  return entries.map(([reason, count]) => `${count} ${reason.replace(/_/g, " ")}`).join("; ");
}

export function ClearRecordsButton({
  endpoint,
  recordLabel,
  description,
  filters,
  selectedIds = [],
  counts,
  scopes,
  canClear,
  onCleared,
  redirectTo,
  label = "Clear records",
  className,
}: {
  endpoint: string;
  recordLabel: string;
  description: string;
  filters?: ClearFilters;
  selectedIds?: string[];
  counts: { selected?: number; filtered: number; all: number };
  scopes?: ClearScopeOption[];
  canClear: boolean;
  onCleared?: () => void;
  redirectTo?: string;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const availableScopes = useMemo<ClearScopeOption[]>(() => {
    if (scopes) return scopes;
    return selectedIds.length > 0 ? ["selected", "filtered", "all"] : ["filtered", "all"];
  }, [scopes, selectedIds.length]);
  const selectedCount = selectedIds.length;
  const totalEligible = counts.filtered + counts.all + selectedCount;
  const initialScope = useMemo<ClearScope>(() => {
    if (availableScopes.includes("selected") && selectedCount > 0) return "selected";
    if (availableScopes.includes("filtered") && counts.filtered > 0) return "filtered";
    return "all";
  }, [availableScopes, counts.filtered, selectedCount]);
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<ClearScope>(initialScope);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canClear) return null;

  const scopeCount = (value: ClearScope): number => {
    if (value === "selected") return selectedCount;
    if (value === "filtered") return counts.filtered;
    return counts.all;
  };

  const scopeLabel = (value: ClearScope): string => {
    if (value === "selected") return `Selected records (${scopeCount(value)})`;
    if (value === "filtered") return `Filtered records (${scopeCount(value)})`;
    return `All eligible records (${scopeCount(value)})`;
  };
  const requiresConfirmation =
    scope === "all" || (scope === "filtered" && !hasMeaningfulFilters(filters));

  async function clear() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope,
          ids: scope === "selected" ? selectedIds : undefined,
          filters: scope === "filtered" ? filters : undefined,
          confirmation: requiresConfirmation ? "CLEAR RECORDS" : undefined,
        }),
      });
      const body = (await response.json().catch(() => null)) as ClearResponse | null;
      if (!response.ok) {
        const message = body?.error?.message ?? "Records could not be cleared.";
        setError(message);
        toast({ title: "Clear records failed", description: message, variant: "error" });
        return;
      }

      const cleared = body?.cleared ?? 0;
      const skipped = body?.skipped ?? 0;
      const hasMore = Boolean(body?.hasMore);
      const reasons = reasonText(body?.reasons);
      const details = [
        skipped > 0 ? `${skipped} protected or ineligible ${recordLabel} remain.` : null,
        reasons,
        hasMore ? "More eligible records remain; run clear records again." : null,
      ]
        .filter(Boolean)
        .join(" ");

      toast({
        title: cleared > 0 ? `${cleared} ${recordLabel} cleared` : "No records cleared",
        description: details || undefined,
        variant: skipped > 0 || hasMore ? "info" : cleared > 0 ? "success" : "info",
      });
      setOpen(false);
      onCleared?.();

      if (redirectTo) {
        router.push(redirectTo);
        router.refresh();
        return;
      }

      const url = new URL(window.location.href);
      url.searchParams.delete("page");
      router.replace(`${url.pathname}${url.search}`);
      router.refresh();
    } catch {
      const message = "Network error. Please try again.";
      setError(message);
      toast({ title: "Clear records failed", description: message, variant: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setScope(initialScope);
          setError(null);
          setOpen(true);
        }}
        disabled={totalEligible === 0}
        title={totalEligible === 0 ? "No eligible records" : undefined}
        className={cn("btn btn-secondary btn-sm", className)}
      >
        <Eraser className="size-3.5" />
        {label}
      </button>

      <ConfirmDialog
        key={scope}
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
        title={`Clear ${recordLabel}?`}
        description={description}
        confirmLabel={pending ? "Working…" : "Clear records"}
        danger
        pending={pending}
        confirmationPhrase={requiresConfirmation ? "CLEAR RECORDS" : undefined}
        onConfirm={clear}
      >
        <div className="space-y-2">
          {availableScopes.map((value) => {
            const count = scopeCount(value);
            return (
              <label
                key={value}
                className={cn(
                  "flex cursor-pointer items-start gap-2 border p-2.5 text-sm",
                  scope === value ? "border-primary bg-primary/5" : "border-border",
                  count === 0 && "cursor-not-allowed opacity-50",
                )}
              >
                <input
                  type="radio"
                  name="clear-scope"
                  value={value}
                  checked={scope === value}
                  onChange={() => setScope(value)}
                  disabled={count === 0 || pending}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="block font-medium">{scopeLabel(value)}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {value === "selected"
                      ? "Only the rows selected on this page."
                      : value === "filtered"
                        ? "Records matching the current search and filters."
                        : "Every eligible record in this category."}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}
        {pending ? <Loader2 className="mt-3 size-4 animate-spin text-muted-foreground" /> : null}
      </ConfirmDialog>
    </>
  );
}

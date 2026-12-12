"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Play, RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function CleanupActions({ canRun }: { canRun: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirmRun, setConfirmRun] = useState(false);
  const [pending, setPending] = useState<"run" | "retry" | null>(null);

  async function call(action: "run" | "retry") {
    setPending(action);
    try {
      const response = await fetch("/api/admin/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; filesFound?: number; filesDeleted?: number; filesFailed?: number; results?: Array<{ status?: string }> }
        | null;
      if (!response.ok) {
        toast({ title: "Cleanup failed", description: body?.error?.message, variant: "error" });
        return;
      }
      if (action === "run") {
        toast({
          title: "Cleanup finished",
          description: `${body?.filesFound ?? 0} found · ${body?.filesDeleted ?? 0} deleted · ${body?.filesFailed ?? 0} failed`,
          variant: body?.filesFailed ? "error" : "success",
        });
      } else {
        const failed = body?.results?.filter((result) => result.status === "failed").length ?? 0;
        toast({
          title: "Deletion retries finished",
          description: failed > 0 ? `${failed} job${failed === 1 ? "" : "s"} still failing.` : "All retried jobs completed.",
          variant: failed > 0 ? "error" : "success",
        });
      }
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(null);
      setConfirmRun(false);
    }
  }

  if (!canRun) {
    return <span className="badge badge-muted">Read-only cleanup access</span>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setConfirmRun(true)} disabled={pending !== null} className="btn btn-primary btn-sm">
        {pending === "run" ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
        Run cleanup
      </button>
      <button type="button" onClick={() => void call("retry")} disabled={pending !== null} className="btn btn-secondary btn-sm">
        {pending === "retry" ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
        Retry failed deletions
      </button>
      <ConfirmDialog
        open={confirmRun}
        onOpenChange={setConfirmRun}
        title="Run cleanup now?"
        description="Expired files and objects will be processed. The process is idempotent and does not touch active files."
        confirmLabel="Run cleanup"
        pending={pending === "run"}
        onConfirm={() => call("run")}
      />
    </div>
  );
}

export function RetryJobButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, setPending] = useState(false);

  async function retry() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/cleanup/jobs/${jobId}/retry`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string } | string; ok?: boolean }
        | null;
      if (!response.ok) {
        const message = typeof body?.error === "string" ? body.error : body?.error?.message;
        toast({ title: "Retry failed", description: message, variant: "error" });
        return;
      }
      toast({
        title: body?.ok ? "Deletion completed" : "Deletion still failing",
        description: typeof body?.error === "string" ? body.error : undefined,
        variant: body?.ok ? "success" : "error",
      });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <button type="button" onClick={() => void retry()} disabled={pending} className="btn btn-secondary btn-sm">
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
      Retry
    </button>
  );
}

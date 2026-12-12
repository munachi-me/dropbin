"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function AdminFileActions({
  fileId,
  fileName,
  deletionFailed,
  canDelete,
  canRetry,
}: {
  fileId: string;
  fileName: string;
  deletionFailed: boolean;
  canDelete: boolean;
  canRetry: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/files/${fileId}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; results?: Array<{ status: string; error?: string }> }
        | null;
      if (!response.ok) {
        toast({ title: "Deletion failed", description: body?.error?.message, variant: "error" });
        return;
      }
      const failed = body?.results?.some((result) => result.status === "failed");
      toast({
        title: failed ? "Deletion pending" : "File deleted",
        description: failed ? "Storage did not confirm removal. Retry from this page." : "The public link now reflects the change.",
        variant: failed ? "error" : "success",
      });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
      setConfirm(false);
    }
  }

  async function retry() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/files/${fileId}/retry`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string }; status?: string } | null;
      if (!response.ok) {
        toast({ title: "Retry failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Deletion retried", description: body?.status ? `Status: ${body.status}` : undefined, variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {canRetry && deletionFailed ? (
        <button type="button" onClick={() => void retry()} disabled={pending} className="btn btn-secondary btn-sm">
          <RotateCcw className="size-3.5" />
          Retry deletion
        </button>
      ) : null}
      {canDelete ? (
        <button type="button" onClick={() => setConfirm(true)} disabled={pending} className="btn btn-danger btn-sm">
          <Trash2 className="size-3.5" />
          Delete file
        </button>
      ) : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this file?"
        description={`${fileName} will be removed from storage and all public links. This cannot be undone.`}
        confirmLabel="Delete file"
        danger
        pending={pending}
        onConfirm={remove}
      />
    </div>
  );
}

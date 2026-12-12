"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function AdminUploadActions({
  uploadId,
  label,
  canDelete,
}: {
  uploadId: string;
  label: string;
  canDelete: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/uploads/${uploadId}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Deletion failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Upload deleted", description: "Files and public links were closed.", variant: "success" });
      router.push("/admin/uploads");
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
      setConfirm(false);
    }
  }

  if (!canDelete) return null;
  return (
    <>
      <button type="button" onClick={() => setConfirm(true)} disabled={pending} className="btn btn-danger btn-sm">
        <Trash2 className="size-3.5" />
        Delete upload
      </button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this upload?"
        description={`${label} and all of its files will be removed. This does not require the guest management link.`}
        confirmLabel="Delete upload"
        danger
        pending={pending}
        onConfirm={remove}
      />
    </>
  );
}

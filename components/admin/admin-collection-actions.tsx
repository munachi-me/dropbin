"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function AdminCollectionActions({
  collectionId,
  name,
  canDelete,
}: {
  collectionId: string;
  name: string;
  canDelete: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/collections/${collectionId}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Deletion failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Collection deleted", description: "The upload session and its links were closed.", variant: "success" });
      router.push("/admin/collections");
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
        Delete collection
      </button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this collection?"
        description={`${name} and all of its files will be removed from storage. Public links will stop working.`}
        confirmLabel="Delete collection"
        danger
        pending={pending}
        onConfirm={remove}
      />
    </>
  );
}

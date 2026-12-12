"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

export function AdminRevokeButton({ linkId, canRevoke }: { linkId: string; canRevoke: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);

  async function revoke() {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/share-links/${linkId}/revoke`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Revoke failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Public link revoked", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
      setConfirm(false);
    }
  }

  if (!canRevoke) return null;
  return (
    <>
      <button type="button" onClick={() => setConfirm(true)} disabled={pending} className="btn btn-secondary btn-sm">
        <Ban className="size-3.5" />
        Revoke
      </button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Revoke this public link?"
        description="Recipients will no longer be able to download through this link. The files remain stored until deleted."
        confirmLabel="Revoke link"
        danger
        pending={pending}
        onConfirm={revoke}
      />
    </>
  );
}

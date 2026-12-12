"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, KeyRound } from "lucide-react";
import { useToast } from "@/components/ui/toast";

export function AdminPasswordForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "The password could not be changed.");
        return;
      }
      toast({ title: "Password changed", description: "Sign in again with your new password.", variant: "success" });
      router.push("/admin/login");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}
      <div className="space-y-1.5">
        <label htmlFor="current-password" className="label">Current password</label>
        <input id="current-password" type="password" className="input" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="new-password" className="label">New password</label>
        <input id="new-password" type="password" className="input" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={12} autoComplete="new-password" />
        <p className="hint">At least 12 characters, including a letter and a number.</p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-password" className="label">Confirm new password</label>
        <input id="confirm-password" type="password" className="input" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} autoComplete="new-password" />
      </div>
      <button type="submit" disabled={pending} className="btn btn-primary">
        <KeyRound className="size-4" />
        {pending ? "Changing…" : "Change password"}
      </button>
      <p className="text-xs text-muted-foreground">Changing your password signs out all of your active sessions.</p>
    </form>
  );
}

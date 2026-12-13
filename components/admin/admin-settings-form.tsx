"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Save } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import type { PlatformSettings } from "@/lib/services/settings";

export function AdminSettingsForm({
  settings,
  canManage,
}: {
  settings: PlatformSettings;
  canManage: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [managementLinkTtlHours, setManagementLinkTtlHours] = useState(String(settings.managementLinkTtlHours));
  const [cleanupBatchSize, setCleanupBatchSize] = useState(String(settings.cleanupBatchSize));
  const [blockedExtensions, setBlockedExtensions] = useState(settings.blockedExtensions.join(", "));
  const [siteContactEmail, setSiteContactEmail] = useState(settings.siteContactEmail);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          managementLinkTtlHours: Number(managementLinkTtlHours),
          cleanupBatchSize: Number(cleanupBatchSize),
          blockedExtensions: blockedExtensions.split(",").map((value) => value.trim()).filter(Boolean),
          siteContactEmail,
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "Settings could not be saved.");
        return;
      }
      toast({ title: "Settings saved", variant: "success" });
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <section className="border p-5">
        <h2 className="text-sm font-semibold">Management links</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Management links have their own finite lifetime, capped by the original upload expiry. Existing links keep the expiry they were created with.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="management-ttl" className="label">Management link lifetime (hours)</label>
            <input
              id="management-ttl"
              type="number"
              min="1"
              max="720"
              className="input"
              value={managementLinkTtlHours}
              onChange={(event) => setManagementLinkTtlHours(event.target.value)}
              disabled={!canManage}
              required
            />
            <p className="hint">Between 1 hour and 30 days. Applied to new uploads and capped by each upload&apos;s expiration.</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cleanup-batch" className="label">Cleanup batch size</label>
            <input
              id="cleanup-batch"
              type="number"
              min="1"
              max="500"
              className="input"
              value={cleanupBatchSize}
              onChange={(event) => setCleanupBatchSize(event.target.value)}
              disabled={!canManage}
              required
            />
            <p className="hint">Maximum files processed per cleanup run.</p>
          </div>
        </div>
      </section>

      <section className="border p-5">
        <h2 className="text-sm font-semibold">Upload safety</h2>
        <div className="mt-4 space-y-1.5">
          <label htmlFor="blocked-extensions" className="label">Blocked file extensions</label>
          <textarea
            id="blocked-extensions"
            className="textarea mono"
            rows={3}
            value={blockedExtensions}
            onChange={(event) => setBlockedExtensions(event.target.value)}
            disabled={!canManage}
            placeholder="exe, bat, cmd, ps1"
          />
          <p className="hint">Comma-separated, without dots. Extensions are blocked on the server before upload.</p>
        </div>
      </section>

      <section className="border p-5">
        <h2 className="text-sm font-semibold">Contact address</h2>
        <div className="mt-4 space-y-1.5">
          <label htmlFor="contact-email" className="label">Public contact email</label>
          <input
            id="contact-email"
            type="email"
            className="input"
            value={siteContactEmail}
            onChange={(event) => setSiteContactEmail(event.target.value)}
            disabled={!canManage}
            required
          />
          <p className="hint">Shown on the contact page and used as the reply-to address for the operator.</p>
        </div>
      </section>

      {canManage ? (
        <button type="submit" disabled={pending} className="btn btn-primary">
          <Save className="size-4" />
          {pending ? "Saving…" : "Save settings"}
        </button>
      ) : (
        <p className="text-xs text-muted-foreground">Your role has read-only access to platform settings.</p>
      )}
    </form>
  );
}

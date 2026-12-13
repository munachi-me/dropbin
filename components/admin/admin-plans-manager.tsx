"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, CreditCard, Loader2, Pencil, Plus, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { formatBytes, hoursLabel } from "@/lib/utils";
import type { PlanRecord } from "@/lib/types";
import type { GuestPlanStatus } from "@/lib/services/plans";

const FEATURE_LABELS: Record<string, string> = {
  passwordProtection: "Password protection",
  collections: "Collections",
  unlimitedDownloads: "Unlimited downloads",
  customBranding: "Custom branding",
  prioritySupport: "Priority support",
};

function mb(value: number): string {
  return String(Math.round((value / (1024 * 1024)) * 100) / 100);
}

function toBytes(value: string): number {
  const parsed = Number(value);
  return Math.max(0, Math.round((Number.isFinite(parsed) ? parsed : 0) * 1024 * 1024));
}

const GUEST_REASON: Record<GuestPlanStatus["reason"], string> = {
  ready: "An eligible free plan is active and serving guest uploads.",
  alternate_plan: "Guest uploads are using another eligible free plan because the Free plan is not eligible.",
  missing_free: "No plan with the free slug exists.",
  free_inactive: "The Free plan is inactive.",
  free_coming_soon: "The Free plan is marked coming soon.",
  free_paid: "The Free plan has a non-zero price.",
  no_eligible_plan: "No active, free, non-coming-soon plan is available.",
};

export function AdminPlansManager({
  plans,
  usage,
  guestStatus,
  canManage,
}: {
  plans: PlanRecord[];
  usage: Record<string, number>;
  guestStatus: GuestPlanStatus;
  canManage: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [editing, setEditing] = useState<PlanRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<PlanRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoring, setRestoring] = useState(false);

  async function remove(plan: PlanRecord) {
    setDeleting(true);
    try {
      const response = await fetch(`/api/admin/plans/${plan.id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Plan not deleted", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Plan deleted", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  }

  async function restoreGuest() {
    setRestoring(true);
    try {
      const response = await fetch("/api/admin/plans/guest", { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Guest plan not restored", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Guest uploads restored", description: "The Free plan is active and set as the default guest plan.", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setRestoring(false);
      setConfirmRestore(false);
    }
  }

  const guestHealthy = guestStatus.eligible && guestStatus.reason === "ready" && guestStatus.defaultCount === 1;

  return (
    <div className="space-y-4">
      <section className={guestHealthy ? "panel border-success/30 p-4" : "panel border-warning/40 p-4"}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className={guestHealthy ? "grid size-9 shrink-0 place-items-center rounded-md bg-success/10 text-success" : "grid size-9 shrink-0 place-items-center rounded-md bg-warning/10 text-warning"}>
              {guestHealthy ? <CheckCircle2 className="size-4" /> : <ShieldAlert className="size-4" />}
            </span>
            <div>
              <p className="eyebrow">Guest upload availability</p>
              <h2 className="mt-1 font-semibold">
                {guestHealthy ? "Guest uploads are live" : "Guest uploads need attention"}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {guestHealthy
                  ? `Serving guest uploads with ${guestStatus.plan?.name ?? "the Free plan"}. The default guest plan is explicit and eligible.`
                  : GUEST_REASON[guestStatus.reason]}
              </p>
              {guestStatus.plan ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Active guest plan: <span className="font-medium text-foreground">{guestStatus.plan.name}</span>{" "}
                  <span className="mono">/{guestStatus.plan.slug}</span>
                  {guestStatus.defaultCount !== 1 ? ` · ${guestStatus.defaultCount} default plans` : " · default"}
                </p>
              ) : null}
              {guestStatus.freePlan && guestStatus.reason === "alternate_plan" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Free plan status: {guestStatus.freePlan.isActive ? "active" : "inactive"},{" "}
                  {guestStatus.freePlan.isComingSoon ? "coming soon" : "available"}, price{" "}
                  {guestStatus.freePlan.priceCents === 0 ? "free" : "paid"}.
                </p>
              ) : null}
            </div>
          </div>
          {canManage && !guestHealthy ? (
            <button type="button" onClick={() => setConfirmRestore(true)} className="btn btn-secondary btn-sm shrink-0">
              <RefreshCw className="size-3.5" />
              Restore guest uploads
            </button>
          ) : null}
        </div>
      </section>

      {canManage ? (
        <div className="flex justify-end">
          <button type="button" onClick={() => setCreating(true)} className="btn btn-primary btn-sm">
            <Plus className="size-3.5" />
            New plan
          </button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan) => (
          <article key={plan.id} className="border flex flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">{plan.name}</h2>
                  {plan.isDefault ? <span className="badge badge-primary">Default</span> : null}
                  {plan.isComingSoon ? <span className="badge badge-warning">Coming soon</span> : null}
                  {!plan.isActive ? <span className="badge badge-muted">Inactive</span> : null}
                </div>
                <p className="mono mt-0.5 text-[11px] text-muted-foreground">/{plan.slug}</p>
              </div>
              <span className="text-right">
                <span className="text-lg font-semibold">${(plan.priceCents / 100).toFixed(2)}</span>
                <span className="block text-[11px] text-muted-foreground">{plan.billingInterval.replace(/_/g, " ")}</span>
              </span>
            </div>
            {plan.description ? <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{plan.description}</p> : null}
            <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Per file</dt>
                <dd className="mt-0.5 font-medium">{formatBytes(plan.maxFileSizeBytes)}</dd>
              </div>
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Per upload</dt>
                <dd className="mt-0.5 font-medium">{formatBytes(plan.maxUploadSizeBytes)}</dd>
              </div>
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Files</dt>
                <dd className="mt-0.5 font-medium">{plan.maxFilesPerUpload}</dd>
              </div>
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Uploads used</dt>
                <dd className="mt-0.5 font-medium">{usage[plan.id] ?? 0}</dd>
              </div>
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Expiration</dt>
                <dd className="mt-0.5 font-medium">
                  {plan.allowedExpirationHours.map((hours) => hoursLabel(hours)).join(", ")}
                </dd>
              </div>
              <div className="rounded-[3px] bg-muted/40 p-2">
                <dt className="text-muted-foreground">Default / max</dt>
                <dd className="mt-0.5 font-medium">
                  {hoursLabel(plan.defaultExpirationHours)} / {hoursLabel(plan.maxExpirationHours)}
                </dd>
              </div>
            </dl>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.entries(plan.features).filter(([, enabled]) => enabled).map(([key]) => (
                <span key={key} className="badge badge-muted">
                  {FEATURE_LABELS[key] ?? key}
                </span>
              ))}
            </div>
            {canManage ? (
              <div className="mt-auto flex gap-2 pt-4">
                <button type="button" onClick={() => setEditing(plan)} className="btn btn-secondary btn-sm flex-1">
                  <Pencil className="size-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(plan)}
                  disabled={plan.isDefault}
                  className="btn btn-secondary btn-sm text-destructive"
                  aria-label={`Delete ${plan.name}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ) : null}
          </article>
        ))}
      </div>

      {plans.length === 0 ? (
        <div className="border p-8 text-center">
          <CreditCard className="mx-auto size-7 text-muted-foreground" />
          <h2 className="mt-3 font-medium">No plans configured</h2>
          <p className="mt-1 text-sm text-muted-foreground">Create a guest plan before uploads can be accepted.</p>
        </div>
      ) : null}

      {creating || editing ? (
        <PlanEditor
          key={editing?.id ?? "new"}
          plan={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmRestore}
        onOpenChange={setConfirmRestore}
        title="Restore guest uploads?"
        description="The Free plan will be activated, priced at zero, marked as the default guest plan, and its entitlements will be resynchronized. Existing file limits and feature settings are preserved."
        confirmLabel="Restore guest uploads"
        pending={restoring}
        onConfirm={() => void restoreGuest()}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        title="Delete this plan?"
        description={confirmDelete ? `${confirmDelete.name} will be removed. Plans used by uploads cannot be deleted.` : undefined}
        confirmLabel="Delete plan"
        danger
        pending={deleting}
        onConfirm={() => (confirmDelete ? remove(confirmDelete) : undefined)}
      />
    </div>
  );
}

function PlanEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: PlanRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    slug: plan?.slug ?? "",
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    priceDollars: plan ? (plan.priceCents / 100).toFixed(2) : "0.00",
    currency: plan?.currency ?? "USD",
    billingInterval: plan?.billingInterval ?? "month",
    maxFileSizeMB: plan ? mb(plan.maxFileSizeBytes) : "50",
    maxUploadMB: plan ? mb(plan.maxUploadSizeBytes) : "50",
    maxFiles: String(plan?.maxFilesPerUpload ?? 5),
    maxCollectionMB: plan ? mb(plan.maxCollectionSizeBytes) : "50",
    expirations: (plan?.allowedExpirationHours ?? [1, 24, 168]).join(", "),
    defaultExpiration: String(plan?.defaultExpirationHours ?? 1),
    maxExpiration: String(plan?.maxExpirationHours ?? 168),
    allowedFileTypes: (plan?.allowedFileTypes ?? []).join(", "),
    downloadLimits: (plan?.downloadLimits ?? [5, 25, 0]).join(", "),
    displayOrder: String(plan?.displayOrder ?? 0),
    isActive: plan?.isActive ?? true,
    isComingSoon: plan?.isComingSoon ?? false,
    isDefault: plan?.isDefault ?? false,
    features: { ...(plan?.features ?? { passwordProtection: true, collections: true }) } as Record<string, boolean>,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function setActive(checked: boolean) {
    setForm((current) => ({ ...current, isActive: checked, isDefault: checked ? current.isDefault : false }));
  }

  function setDefault(checked: boolean) {
    setForm((current) => ({
      ...current,
      isDefault: checked,
      isActive: checked ? true : current.isActive,
      isComingSoon: checked ? false : current.isComingSoon,
    }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const expirations = form.expirations
      .split(",")
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isFinite(value) && value > 0);
    const limits = form.downloadLimits.split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value >= 0);
    const defaultExpiration = Number(form.defaultExpiration);
    const maxExpiration = Number(form.maxExpiration);
    const allowedFileTypes = form.allowedFileTypes
      .split(",")
      .map((value) => value.trim().toLowerCase().replace(/^\./, ""))
      .filter(Boolean);
    if (expirations.length === 0) {
      setError("Add at least one expiration duration in hours. Fractions are allowed, for example 0.25 for 15 minutes.");
      setPending(false);
      return;
    }
    if (!expirations.includes(defaultExpiration)) {
      setError("The default expiration must match one of the expiration options.");
      setPending(false);
      return;
    }
    if (maxExpiration < defaultExpiration || expirations.some((hours) => hours > maxExpiration)) {
      setError("The maximum expiration must be at least the default and every allowed option.");
      setPending(false);
      return;
    }
    if (limits.length === 0) {
      setError("Add at least one download limit. Use 0 for unlimited.");
      setPending(false);
      return;
    }
    const payload = {
      slug: form.slug,
      name: form.name,
      description: form.description || undefined,
      priceCents: Math.round(Number(form.priceDollars) * 100),
      currency: form.currency,
      billingInterval: form.billingInterval,
      maxFileSizeBytes: toBytes(form.maxFileSizeMB),
      maxUploadSizeBytes: toBytes(form.maxUploadMB),
      maxFilesPerUpload: Number(form.maxFiles),
      maxCollectionSizeBytes: toBytes(form.maxCollectionMB),
      allowedExpirationHours: expirations,
      defaultExpirationHours: defaultExpiration,
      maxExpirationHours: maxExpiration,
      allowedFileTypes,
      downloadLimits: limits,
      features: form.features,
      isActive: form.isActive,
      isComingSoon: form.isComingSoon,
      isDefault: form.isDefault,
      displayOrder: Number(form.displayOrder),
    };
    try {
      const response = await fetch(plan ? `/api/admin/plans/${plan.id}` : "/api/admin/plans", {
        method: plan ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "The plan could not be saved.");
        return;
      }
      toast({ title: plan ? "Plan updated" : "Plan created", variant: "success" });
      onSaved();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto border bg-card">
        <div className="sticky top-0 flex items-center justify-between border-b bg-card px-5 py-3">
          <h2 className="font-semibold">{plan ? `Edit ${plan.name}` : "New plan"}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4 p-5">
          {error ? (
            <div role="alert" className="flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-name">Name</label>
              <input id="plan-name" className="input" value={form.name} onChange={(event) => set("name", event.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-slug">Slug</label>
              <input id="plan-slug" className="input mono" value={form.slug} onChange={(event) => set("slug", event.target.value)} required pattern="[a-z0-9-]+" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="label" htmlFor="plan-description">Description</label>
              <textarea id="plan-description" className="textarea" rows={2} value={form.description} onChange={(event) => set("description", event.target.value)} maxLength={500} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-price">Price (USD)</label>
              <input id="plan-price" type="number" min="0" step="0.01" className="input" value={form.priceDollars} onChange={(event) => set("priceDollars", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-interval">Billing interval</label>
              <select id="plan-interval" className="select" value={form.billingInterval} onChange={(event) => set("billingInterval", event.target.value as typeof form.billingInterval)}>
                <option value="month">Monthly</option>
                <option value="year">Yearly</option>
                <option value="one_time">One time</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-file">Max file size (MB)</label>
              <input id="plan-file" type="number" min="1" className="input" value={form.maxFileSizeMB} onChange={(event) => set("maxFileSizeMB", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-upload">Max upload size (MB)</label>
              <input id="plan-upload" type="number" min="1" className="input" value={form.maxUploadMB} onChange={(event) => set("maxUploadMB", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-files">Max files per upload</label>
              <input id="plan-files" type="number" min="1" max="1000" className="input" value={form.maxFiles} onChange={(event) => set("maxFiles", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-collection">Max collection size (MB)</label>
              <input id="plan-collection" type="number" min="1" className="input" value={form.maxCollectionMB} onChange={(event) => set("maxCollectionMB", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-expirations">Expiration options (hours)</label>
              <input id="plan-expirations" className="input mono" value={form.expirations} onChange={(event) => set("expirations", event.target.value)} placeholder="0.25, 0.5, 1, 2" />
              <p className="hint">Fractions are allowed: 0.25 = 15 minutes, 0.5 = 30 minutes.</p>
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-default-expiration">Default expiration (hours)</label>
              <input id="plan-default-expiration" type="number" min="0.01" step="0.25" className="input" value={form.defaultExpiration} onChange={(event) => set("defaultExpiration", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-max-expiration">Hard maximum expiration (hours)</label>
              <input id="plan-max-expiration" type="number" min="0.01" step="0.25" className="input" value={form.maxExpiration} onChange={(event) => set("maxExpiration", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-file-types">Allowed file types (optional)</label>
              <input id="plan-file-types" className="input mono" value={form.allowedFileTypes} onChange={(event) => set("allowedFileTypes", event.target.value)} placeholder="pdf, png, jpg, zip" />
              <p className="hint">Comma-separated extensions. Leave empty to allow all non-blocked types.</p>
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-limits">Download limits (0 = unlimited)</label>
              <input id="plan-limits" className="input mono" value={form.downloadLimits} onChange={(event) => set("downloadLimits", event.target.value)} placeholder="1, 5, 25, 0" />
            </div>
            <div className="space-y-1.5">
              <label className="label" htmlFor="plan-order">Display order</label>
              <input id="plan-order" type="number" min="0" max="1000" className="input" value={form.displayOrder} onChange={(event) => set("displayOrder", event.target.value)} />
            </div>
          </div>

          <fieldset className="space-y-2 rounded-[3px] border p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">Features</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(FEATURE_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(form.features[key])}
                    onChange={(event) => set("features", { ...form.features, [key]: event.target.checked })}
                    className="size-4 rounded border-input accent-primary"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2 rounded-[3px] border p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">Availability</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(event) => setActive(event.target.checked)} className="size-4 rounded border-input accent-primary" />
              Active
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isComingSoon} onChange={(event) => set("isComingSoon", event.target.checked)} className="size-4 rounded border-input accent-primary" />
              Coming soon
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isDefault} onChange={(event) => setDefault(event.target.checked)} className="size-4 rounded border-input accent-primary" />
              Default guest plan
              <span className="text-xs text-muted-foreground">Must be active, free, and not coming soon.</span>
            </label>
          </fieldset>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={pending} className="btn btn-primary" aria-busy={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              {pending ? "Saving…" : plan ? "Save changes" : "Create plan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

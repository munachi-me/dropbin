import Link from "next/link";
import { GITHUB_ISSUES_URL } from "@/lib/site-links";
import { cn, formatBytes, formatPrice, hoursLabel } from "@/lib/utils";
import type { PlanRecord } from "@/lib/types";

const featureLabels: Record<string, string> = {
  passwordProtection: "Password-protected links",
  customExpiration: "Custom expiration",
  downloadLimits: "Download limits",
  collections: "Multi-file collections",
  qrCodes: "QR codes",
  analytics: "Download analytics",
  apiAccess: "API access",
  customBranding: "Custom branding",
  prioritySupport: "Priority support",
};

function expirationRange(hours: number[]): string {
  if (hours.length === 0) return "Fixed";
  const min = Math.min(...hours);
  const max = Math.max(...hours);
  return min === max ? hoursLabel(min) : `${hoursLabel(min)} – ${hoursLabel(max)}`;
}

function downloadRange(limits: number[]): string {
  if (limits.length === 0) return "Unlimited";
  const max = Math.max(...limits);
  return max === 0 ? "Unlimited" : `Up to ${max}`;
}

export function PlanCard({ plan, featured = false }: { plan: PlanRecord; featured?: boolean }) {
  const enabledFeatures = Object.entries(plan.features).filter(([, enabled]) => enabled);
  const disabledFeatures = Object.entries(plan.features).filter(([, enabled]) => !enabled);
  const isFree = plan.priceCents === 0;
  const interval = plan.billingInterval === "one_time" ? "one time" : `per ${plan.billingInterval}`;

  return (
    <article
      className={cn(
        "flex flex-col border bg-card p-5 sm:p-6",
        featured ? "border-foreground/25" : "border-border",
        plan.isComingSoon && "bg-muted/20",
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold tracking-tight">{plan.name}</h3>
            {featured ? <span className="badge badge-primary">Guest default</span> : null}
            {plan.isComingSoon ? <span className="badge badge-warning">Coming soon</span> : null}
            {!plan.isActive ? <span className="badge badge-muted">Inactive</span> : null}
          </div>
          <p className="mono mt-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">/{plan.slug}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-semibold tracking-tight">{formatPrice(plan.priceCents, plan.currency)}</p>
          <p className="text-[10px] text-muted-foreground">{isFree ? "forever" : interval}</p>
        </div>
      </div>

      {plan.description ? <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{plan.description}</p> : null}

      <dl className="mt-5 divide-y border-y text-[13px]">
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Max file size</dt>
          <dd className="font-medium">{formatBytes(plan.maxFileSizeBytes)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Max upload</dt>
          <dd className="font-medium">{formatBytes(plan.maxUploadSizeBytes)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Files per upload</dt>
          <dd className="font-medium">{plan.maxFilesPerUpload}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Expiration</dt>
          <dd className="font-medium">{expirationRange(plan.allowedExpirationHours)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Maximum expiry</dt>
          <dd className="font-medium">{hoursLabel(plan.maxExpirationHours)}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2">
          <dt className="text-muted-foreground">Download limit</dt>
          <dd className="font-medium">{downloadRange(plan.downloadLimits)}</dd>
        </div>
      </dl>

      <ul className="mt-5 space-y-2 text-[13px]">
        {enabledFeatures.map(([key]) => (
          <li key={key} className="flex items-start gap-2">
            <span className="mt-0.5 font-mono text-success" aria-hidden="true">+</span>
            <span>{featureLabels[key] ?? key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
          </li>
        ))}
        {disabledFeatures.map(([key]) => (
          <li key={key} className="flex items-start gap-2 text-muted-foreground">
            <span className="mt-0.5 font-mono" aria-hidden="true">−</span>
            <span>{featureLabels[key] ?? key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        {plan.isComingSoon ? (
          <button type="button" className="btn btn-secondary w-full" disabled>
            Coming soon
          </button>
        ) : isFree ? (
          <Link href={`/drop?plan=${plan.slug}`} className="btn btn-primary w-full">
            Upload with this plan
          </Link>
        ) : (
          <a
            href={GITHUB_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary w-full"
          >
            Ask about this plan
          </a>
        )}
        {!isFree && !plan.isComingSoon ? (
          <p className="mt-2 text-center text-[10px] text-muted-foreground">Checkout is not enabled in this deployment.</p>
        ) : null}
      </div>
    </article>
  );
}

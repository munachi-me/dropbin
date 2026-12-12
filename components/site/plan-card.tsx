import Link from "next/link";
import { Check, Minus, Sparkles } from "lucide-react";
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
    <div
      className={cn(
        "card relative flex flex-col p-6",
        featured && "border-primary/40 shadow-lg ring-1 ring-primary/20",
        plan.isComingSoon && "opacity-80",
      )}
    >
      {featured ? (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground">
          Default guest plan
        </span>
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{plan.name}</h3>
          {plan.description ? <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{plan.description}</p> : null}
        </div>
        {plan.isComingSoon ? <span className="badge badge-warning">Coming soon</span> : null}
      </div>
      <div className="mt-5 flex items-baseline gap-1.5">
        <span className="text-3xl font-semibold tracking-tight">{formatPrice(plan.priceCents, plan.currency)}</span>
        {plan.priceCents > 0 ? <span className="text-xs text-muted-foreground">{interval}</span> : null}
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 border-y py-4 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Max file size</dt>
          <dd className="mt-0.5 font-medium">{formatBytes(plan.maxFileSizeBytes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Files per upload</dt>
          <dd className="mt-0.5 font-medium">{plan.maxFilesPerUpload}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Expiration</dt>
          <dd className="mt-0.5 font-medium">{expirationRange(plan.allowedExpirationHours)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Download limit</dt>
          <dd className="mt-0.5 font-medium">{downloadRange(plan.downloadLimits)}</dd>
        </div>
      </dl>

      <ul className="mt-5 space-y-2.5 text-sm">
        {enabledFeatures.map(([key]) => (
          <li key={key} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-success" />
            <span>{featureLabels[key] ?? key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
          </li>
        ))}
        {disabledFeatures.map(([key]) => (
          <li key={key} className="flex items-start gap-2 text-muted-foreground">
            <Minus className="mt-0.5 size-4 shrink-0" />
            <span>{featureLabels[key] ?? key.replace(/([A-Z])/g, " $1").toLowerCase()}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex-1" />
      {plan.isComingSoon ? (
        <button type="button" className="btn btn-secondary w-full" disabled>
          <Sparkles className="size-4" />
          Coming soon
        </button>
      ) : isFree ? (
        <Link href={`/drop?plan=${plan.slug}`} className="btn btn-primary w-full">
          Upload with this plan
        </Link>
      ) : (
        <Link href="/contact" className="btn btn-secondary w-full">
          Ask about this plan
        </Link>
      )}
      {!isFree && !plan.isComingSoon ? (
        <p className="mt-2 text-center text-[11px] text-muted-foreground">Checkout is not enabled yet.</p>
      ) : null}
    </div>
  );
}

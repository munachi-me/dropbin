import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { GITHUB_ISSUES_URL } from "@/lib/site-links";
import { PageHero } from "@/components/site/page-hero";
import { PlanCard } from "@/components/site/plan-card";
import { listPublicPlans } from "@/lib/services/plans";
import { formatBytes, hoursLabel } from "@/lib/utils";
import type { PlanRecord } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pricing" };

export default async function PricingPage() {
  let plans: PlanRecord[] = [];
  let failed = false;
  try {
    plans = await listPublicPlans();
  } catch {
    failed = true;
  }

  const free = plans.find((plan) => plan.slug === "free" && plan.priceCents === 0) ?? plans.find((plan) => plan.priceCents === 0);
  const otherPlans = plans.filter((plan) => plan.id !== free?.id);

  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="The guest plan comes first."
        description="Plans are live database records configured by the platform operator. The free guest plan is usable immediately; paid plans are shown for planning only because checkout is not enabled."
      >
        <Link href="/drop" className="btn btn-primary">
          Upload with the free plan
          <ArrowRight className="size-4" />
        </Link>
      </PageHero>

      <div className="container-wide py-12 sm:py-16">
        {failed ? (
          <div className="mx-auto max-w-xl border p-7">
            <p className="eyebrow">Plans unavailable</p>
            <h2 className="mt-2 text-lg font-semibold">The plan records could not be loaded.</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              The upload service may also be unavailable. Try again shortly, or report the problem on GitHub if it
              continues.
            </p>
            <div className="mt-5 flex gap-2">
              <Link href="/pricing" className="btn btn-primary">Try again</Link>
              <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                GitHub
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          </div>
        ) : plans.length === 0 ? (
          <div className="mx-auto max-w-xl border p-7">
            <p className="eyebrow">No public plans</p>
            <h2 className="mt-2 text-lg font-semibold">The operator has not published a plan yet.</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Guest uploads require an eligible free plan. Check back later or ask on GitHub.
            </p>
            <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary mt-5">
              Ask on GitHub
              <ArrowUpRight className="size-3.5" />
            </a>
          </div>
        ) : (
          <>
            {free ? (
              <section className="grid border-y lg:grid-cols-[0.35fr_1fr]">
                <div className="border-b bg-muted/30 p-5 sm:p-7 lg:border-b-0 lg:border-r">
                  <p className="eyebrow">Start here</p>
                  <h2 className="display mt-3 text-4xl">{free.name}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{free.description}</p>
                  <p className="mt-5 text-3xl font-semibold tracking-tight">Free</p>
                  <Link href="/drop" className="btn btn-primary mt-5 w-full">
                    Upload now
                    <ArrowRight className="size-4" />
                  </Link>
                </div>
                <dl className="grid sm:grid-cols-2">
                  {[
                    ["Per file", formatBytes(free.maxFileSizeBytes)],
                    ["Per upload", formatBytes(free.maxUploadSizeBytes)],
                    ["Files per upload", String(free.maxFilesPerUpload)],
                    ["Collection limit", formatBytes(free.maxCollectionSizeBytes)],
                    ["Default expiry", hoursLabel(free.defaultExpirationHours)],
                    ["Maximum expiry", hoursLabel(free.maxExpirationHours)],
                    ["Expiration options", free.allowedExpirationHours.map(hoursLabel).join(", ")],
                    ["Download limits", free.downloadLimits.map((limit) => (limit === 0 ? "Unlimited" : String(limit))).join(", ")],
                  ].map(([label, value], index) => (
                    <div key={label} className={index % 2 === 0 ? "border-b p-5 sm:border-r sm:p-6" : "border-b p-5 sm:p-6"}>
                      <dt className="eyebrow">{label}</dt>
                      <dd className="mt-2 text-sm font-medium leading-relaxed">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {otherPlans.length > 0 ? (
              <section className="pt-12 sm:pt-16">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="eyebrow">More capacity</p>
                    <h2 className="display mt-3 text-3xl sm:text-4xl">Plans for larger handoffs.</h2>
                  </div>
                  <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                    Paid checkout is not implemented. Ask about access on GitHub; no payment is collected on this site.
                  </p>
                </div>
                <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {otherPlans.map((plan) => (
                    <PlanCard key={plan.id} plan={plan} featured={plan.isDefault} />
                  ))}
                </div>
              </section>
            ) : null}

            <section className="mt-12 grid gap-8 border-t pt-8 sm:mt-16 lg:grid-cols-[0.5fr_1fr] lg:gap-16">
              <div>
                <p className="eyebrow">Plan rules</p>
                <h2 className="mt-3 text-xl font-semibold tracking-tight">The limits are server-side.</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  A plan can restrict file size, upload size, collection size, file count, expiration options, download
                  limits, and features. Changing a plan does not retroactively change an existing upload.
                </p>
              </div>
              <div className="divide-y border-y">
                {[
                  ["Free plan", "No registration and no payment. Use the upload page immediately."],
                  ["Paid plan", "Displayed when configured. Checkout is not enabled in this deployment."],
                  ["Coming soon", "Visible for planning. The upload page will not accept it until it is active."],
                  ["Existing uploads", "Original expiry, limits, password, and sharing mode stay fixed."],
                ].map(([title, text]) => (
                  <div key={title} className="grid gap-1 py-4 sm:grid-cols-[0.35fr_1fr] sm:gap-6">
                    <h3 className="text-sm font-medium">{title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </>
  );
}

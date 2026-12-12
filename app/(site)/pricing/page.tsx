import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import { PageHero } from "@/components/site/page-hero";
import { PlanCard } from "@/components/site/plan-card";
import { listPublicPlans } from "@/lib/services/plans";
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

  return (
    <>
      <PageHero
        eyebrow="Pricing"
        title="Plans that match how much you send"
        description="Every plan is a live database record configured by the platform administrator. Limits and features shown here come from those records."
      >
        <Link href="/drop" className="btn btn-primary">
          Upload with the free plan
          <ArrowRight className="size-4" />
        </Link>
      </PageHero>

      <div className="container-page py-16 sm:py-20">
        {failed ? (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <h2 className="font-semibold">Pricing is temporarily unavailable</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The plan records could not be loaded. You can still use the upload page with the default guest plan.
            </p>
            <Link href="/drop" className="btn btn-primary mt-5">
              Go to upload
            </Link>
          </div>
        ) : plans.length === 0 ? (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <h2 className="font-semibold">No public plans are configured yet</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The administrator has not published any plans. Check back soon, or contact us for access.
            </p>
            <Link href="/contact" className="btn btn-secondary mt-5">
              Contact us
            </Link>
          </div>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} featured={plan.isDefault} />
              ))}
            </div>
            <div className="mx-auto mt-8 flex max-w-3xl items-start gap-3 rounded-xl border bg-muted/40 p-4 text-sm text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-primary" />
              <p>
                Paid checkout is not enabled in this deployment. Free plans can be used immediately. For a paid plan, use the
                contact form so an administrator can discuss access. No payment is collected on this site.
              </p>
            </div>
          </>
        )}
      </div>
    </>
  );
}

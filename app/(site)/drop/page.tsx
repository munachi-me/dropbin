import { DropClient } from "@/components/drop/drop-client";
import { listPublicPlans } from "@/lib/services/plans";
import { getSettings } from "@/lib/services/settings";
import type { PlanRecord } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Upload files",
  description: "Upload files without registering. Receive a public download link and a private management link.",
};

export default async function DropPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const params = await searchParams;
  let plans: PlanRecord[] = [];
  let blockedExtensions: string[] = [];
  try {
    plans = (await listPublicPlans()).filter(
      (plan) => plan.isActive && !plan.isComingSoon && plan.priceCents === 0,
    );
  } catch {
    plans = [];
  }
  try {
    blockedExtensions = (await getSettings()).blockedExtensions;
  } catch {
    blockedExtensions = [];
  }
  const requested = params.plan;
  const selected = plans.find((plan) => plan.slug === requested)?.slug ?? plans[0]?.slug ?? "";

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto mb-8 max-w-2xl text-center">
        <p className="text-sm font-medium text-primary">Guest upload</p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Upload files, get two links</h1>
        <p className="mt-3 text-balance text-sm leading-relaxed text-muted-foreground sm:text-base">
          Choose files and sharing settings. When the upload completes, keep the public link for recipients and the private
          link for yourself.
        </p>
      </div>
      <DropClient plans={plans} initialPlanSlug={selected} blockedExtensions={blockedExtensions} />
    </div>
  );
}

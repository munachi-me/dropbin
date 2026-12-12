import { Clock3, HardDrive, ShieldCheck, UploadCloud, UserRound } from "lucide-react";
import { DropClient } from "@/components/drop/drop-client";
import { DropUnavailable } from "@/components/drop/drop-unavailable";
import { getDropAvailability } from "@/lib/services/guest-availability";
import { formatBytes, hoursLabel } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Upload files",
  description: "Upload files without registering. Receive a public download link and a private management link.",
};

export default async function DropPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const params = await searchParams;
  const availability = await getDropAvailability();
  const guestPlan = availability.status === "ready" ? availability.guest.plan : null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col gap-5 border-b pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-primary">
              <UploadCloud className="size-3" />
              Guest upload
            </span>
            <span className="badge badge-muted">No account</span>
          </div>
          <h1 className="mt-3 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
            Send files. Keep control.
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Add files, choose how long they stay available, and upload. You get a public link for recipients and a
            private link to manage the transfer.
          </p>
        </div>

        {guestPlan ? (
          <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-[11px] sm:grid-cols-4 lg:shrink-0">
            <div className="flex items-center gap-2">
              <HardDrive className="size-3.5 text-primary" />
              <div>
                <dt className="text-muted-foreground">Total limit</dt>
                <dd className="mono font-medium">{formatBytes(guestPlan.maxUploadSizeBytes)}</dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Clock3 className="size-3.5 text-primary" />
              <div>
                <dt className="text-muted-foreground">Default</dt>
                <dd className="mono font-medium">{hoursLabel(guestPlan.defaultExpirationHours)}</dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Clock3 className="size-3.5 text-primary" />
              <div>
                <dt className="text-muted-foreground">Maximum</dt>
                <dd className="mono font-medium">{hoursLabel(guestPlan.maxExpirationHours)}</dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <UserRound className="size-3.5 text-primary" />
              <div>
                <dt className="text-muted-foreground">Access</dt>
                <dd className="font-medium">Guest</dd>
              </div>
            </div>
          </dl>
        ) : null}
      </div>

      <div className="mt-6">
        {availability.status === "ready" ? (
          <DropClient
            plans={availability.plans}
            initialPlanSlug={
              availability.plans.find((plan) => plan.slug === params.plan)?.slug ??
              availability.guest.plan?.slug ??
              availability.plans[0]?.slug ??
              ""
            }
            blockedExtensions={availability.blockedExtensions}
          />
        ) : (
          <DropUnavailable kind={availability.status} />
        )}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-success" />
          Files stay private until someone uses the public link.
        </span>
        <span>Expired links stop working immediately.</span>
        <span>Cleanup removes expired objects from storage.</span>
      </div>
    </div>
  );
}

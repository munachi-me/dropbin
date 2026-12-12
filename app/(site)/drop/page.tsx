import { DropClient } from "@/components/drop/drop-client";
import { DropUnavailable } from "@/components/drop/drop-unavailable";
import { getDropAvailability } from "@/lib/services/guest-availability";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Upload files",
  description: "Upload files without registering. Receive a public download link and a private management link.",
};

export default async function DropPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const params = await searchParams;
  const availability = await getDropAvailability();

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto mb-8 max-w-2xl">
        <p className="eyebrow">Guest upload</p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Upload files, get two links</h1>
        <p className="mt-3 max-w-xl text-balance text-sm leading-relaxed text-muted-foreground sm:text-base">
          Choose files and sharing settings. When the upload completes, keep the public link for recipients and the private
          link for yourself.
        </p>
      </div>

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
  );
}

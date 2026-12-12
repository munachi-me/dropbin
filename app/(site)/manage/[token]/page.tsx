import Link from "next/link";
import { KeyRound, ShieldAlert } from "lucide-react";
import { ManageClient } from "@/components/manage/manage-client";
import { getManagedSession } from "@/lib/services/management";
import { getSettings } from "@/lib/services/settings";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Manage upload",
  robots: { index: false, follow: false, nocache: true },
};

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let session;
  try {
    session = await getManagedSession(token);
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : "This management link could not be opened. Check the link and try again.";
    return (
      <div className="container-page py-16">
        <div className="mx-auto max-w-lg border p-7 text-center sm:p-8">
          <div className="mx-auto grid size-10 place-items-center rounded-[3px] bg-warning/10 text-warning">
            <KeyRound className="size-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Management link unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{message}</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/" className="btn btn-secondary">
              Go home
            </Link>
            <Link href="/drop" className="btn btn-primary">
              Start a new upload
            </Link>
          </div>
          <p className="mt-5 flex items-start justify-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
            An administrator can still inspect and remove the upload if needed.
          </p>
        </div>
      </div>
    );
  }

  let blockedExtensions: string[] = [];
  try {
    blockedExtensions = (await getSettings()).blockedExtensions;
  } catch {
    blockedExtensions = [];
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <ManageClient token={token} initialSession={session} blockedExtensions={blockedExtensions} />
    </div>
  );
}

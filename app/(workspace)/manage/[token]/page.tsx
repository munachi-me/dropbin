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
    const code = error instanceof ApiError ? error.code : "";
    const title =
      code === "UPLOAD_EXPIRED"
        ? "This upload has expired"
        : code === "MANAGEMENT_REVOKED"
          ? "Management link revoked"
          : code === "UPLOAD_DELETED"
            ? "Upload deleted"
            : "Management link unavailable";
    return (
      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mx-auto max-w-lg border bg-card p-7 text-center sm:p-8">
          <div className="mx-auto grid size-10 place-items-center rounded-[3px] bg-warning/10 text-warning">
            <KeyRound className="size-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">{title}</h1>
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
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mb-4 flex items-center gap-2 text-[11px] text-muted-foreground">
        <Link href="/drop" className="hover:text-foreground">Workspace</Link>
        <span>/</span>
        <span>Private management</span>
      </div>
      <ManageClient token={token} initialSession={session} blockedExtensions={blockedExtensions} />
    </div>
  );
}

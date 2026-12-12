import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  Download,
  FolderOpen,
  KeyRound,
  Link2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { DownloadPanel } from "@/components/share/download-panel";
import { getPublicShareInfo } from "@/lib/services/shares";
import { formatBytes, formatDate, pluralize } from "@/lib/utils";

export const dynamic = "force-dynamic";

const errorMessages: Record<string, string> = {
  PASSWORD_REQUIRED: "This link is password protected. Enter the password to download.",
  INVALID_PASSWORD: "Incorrect password. Try again.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  LINK_EXPIRED: "This link has expired.",
  GONE: "This collection is no longer available.",
  DOWNLOAD_FAILED: "The download could not be started. Try again.",
};

const unavailableCopy: Record<string, { title: string; description: string }> = {
  expired: { title: "This collection has expired", description: "The uploader set an expiration time and it has passed. Ask them for a new link." },
  revoked: { title: "This link was revoked", description: "The uploader or an administrator turned off this collection link." },
  limit_reached: { title: "Download limit reached", description: "This collection has reached the number of downloads allowed by the uploader." },
  deleted: { title: "This collection was removed", description: "The uploader deleted the collection, or the upload is no longer available." },
  empty: { title: "No files in this collection", description: "The collection does not contain any active files right now." },
};

export default async function SharedCollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error: errorCode } = await searchParams;
  const info = await getPublicShareInfo(token);
  if (!info) notFound();
  const unavailable = !info.available || info.files.length === 0;
  const copy = unavailableCopy[info.reason ?? "empty"] ?? unavailableCopy.empty;

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            DropBin
          </Link>
          <span>/</span>
          <span>Shared collection</span>
        </div>

        {errorCode ? (
          <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {errorMessages[errorCode] ?? errorMessages.DOWNLOAD_FAILED}
          </div>
        ) : null}

        <div className="card overflow-hidden">
          <div className="border-b bg-muted/30 p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <FolderOpen className="size-6" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge badge-primary">
                      <Link2 className="size-3" />
                      Shared collection
                    </span>
                    {info.hasPassword ? (
                      <span className="badge badge-warning">
                        <Lock className="size-3" />
                        Password protected
                      </span>
                    ) : null}
                    {unavailable ? <span className="badge badge-danger">Unavailable</span> : null}
                  </div>
                  <h1 className="mt-2 break-words text-2xl font-semibold tracking-tight">{info.title}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {pluralize(info.files.length, "file")} · {formatBytes(info.totalBytes)}
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-left sm:text-right">
                <p className="text-xs text-muted-foreground">Uploaded</p>
                <p className="text-sm font-medium">{formatDate(info.createdAt)}</p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {unavailable ? (
              <div className="rounded-xl border border-dashed p-8 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <AlertCircle className="size-6" />
                </span>
                <h2 className="mt-4 text-lg font-semibold">{copy.title}</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
                <Link href="/drop" className="btn btn-secondary mt-5">
                  Upload a new collection
                </Link>
              </div>
            ) : (
              <>
                <div className="grid gap-3 border-b pb-5 sm:grid-cols-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="size-3.5" />
                      Available until
                    </p>
                    <p className="mt-0.5 text-sm font-medium">{formatDate(info.expiresAt)}</p>
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Download className="size-3.5" />
                      Downloads
                    </p>
                    <p className="mt-0.5 text-sm font-medium">
                      {info.downloadLimit === null
                        ? `${pluralize(info.downloadCount, "download")} · unlimited`
                        : `${info.downloadCount} of ${info.downloadLimit} used`}
                    </p>
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck className="size-3.5" />
                      Access
                    </p>
                    <p className="mt-0.5 text-sm font-medium">{info.hasPassword ? "Password required" : "Public link"}</p>
                  </div>
                </div>
                <div className="pt-5">
                  <DownloadPanel kind="collection" token={info.token} files={info.files} hasPassword={info.hasPassword} />
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
          <KeyRound className="mt-0.5 size-3.5 shrink-0" />
          This is a public collection page. It cannot delete, modify, or add files. Only the uploader has the private
          management link.
        </div>
      </div>
    </div>
  );
}

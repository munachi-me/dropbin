import Link from "next/link";
import { AlertCircle, Download, KeyRound, Link2, Lock, ShieldCheck } from "lucide-react";
import { DownloadPanel } from "@/components/share/download-panel";
import { formatBytes, formatDate, pluralize } from "@/lib/utils";
import type { PublicShareInfo } from "@/lib/types";

const errorMessages: Record<string, string> = {
  PASSWORD_REQUIRED: "This link is password protected. Enter the password to download.",
  INVALID_PASSWORD: "Incorrect password. Try again.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  LINK_EXPIRED: "This link has expired.",
  GONE: "This file is no longer available.",
  DOWNLOAD_FAILED: "The download could not be started. Try again.",
};

const unavailableCopy: Record<string, { title: string; description: string }> = {
  expired: { title: "This link has expired", description: "The uploader set an expiration time and it has passed. Ask them for a new link." },
  revoked: { title: "This link was revoked", description: "The uploader or an administrator turned off this share link." },
  limit_reached: { title: "Download limit reached", description: "This link has reached the number of downloads allowed by the uploader." },
  deleted: { title: "This file was removed", description: "The uploader deleted this file, or the upload is no longer available." },
  empty: { title: "No file available", description: "There is no active file behind this link." },
};

function extensionLabel(name: string): string {
  const parts = name.split(".");
  return (parts.length > 1 ? parts.pop()! : "file").slice(0, 4).toUpperCase();
}

export function SharePage({
  info,
  kind,
  errorCode,
}: {
  info: PublicShareInfo;
  kind: "file" | "collection";
  errorCode?: string;
}) {
  const unavailable = !info.available || info.files.length === 0;
  const copy = unavailableCopy[info.reason ?? "empty"] ?? unavailableCopy.empty;
  const title = kind === "file" ? "Shared file" : "Shared collection";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Link href="/drop" className="hover:text-foreground">Workspace</Link>
          <span>/</span>
          <span>Recipient view</span>
        </div>

        <header className="mt-4 border-b pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-primary">
              <Link2 className="size-3" />
              {title}
            </span>
            {info.hasPassword ? (
              <span className="badge badge-warning">
                <Lock className="size-3" />
                Password protected
              </span>
            ) : null}
            {unavailable ? <span className="badge badge-danger">Unavailable</span> : null}
          </div>
          <h1 className="mt-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">{info.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {kind === "collection"
              ? `${pluralize(info.files.length, "file")} · ${formatBytes(info.totalBytes)}`
              : info.files[0]
                ? `${formatBytes(info.files[0].size)} · ${info.files[0].mimeType}`
                : "File details are unavailable"}
          </p>
        </header>

        {errorCode ? (
          <div role="alert" className="mt-5 flex items-start gap-2.5 border border-destructive/30 bg-destructive/5 p-3.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {errorMessages[errorCode] ?? errorMessages.DOWNLOAD_FAILED}
          </div>
        ) : null}

        {unavailable ? (
          <div className="mt-6 border border-dashed bg-card/50 p-8 text-center sm:p-12">
            <AlertCircle className="mx-auto size-6 text-muted-foreground" />
            <h2 className="mt-4 text-xl font-semibold">{copy.title}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
            <Link href="/drop" className="btn btn-secondary mt-5">Upload a new file</Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
            <div>
              {kind === "file" && info.files[0] ? (
                <div className="flex items-center gap-4 border-b pb-5">
                  <span className="grid size-12 place-items-center rounded-[3px] border bg-muted/60 font-mono text-[10px] text-muted-foreground">
                    {extensionLabel(info.files[0].name)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-lg font-semibold">{info.files[0].name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatBytes(info.files[0].size)} · {info.files[0].mimeType}
                    </p>
                  </div>
                </div>
              ) : null}
              <DownloadPanel kind={kind} token={info.token} files={info.files} hasPassword={info.hasPassword} />
            </div>

            <aside className="space-y-4 border bg-card/60 p-4 lg:sticky lg:top-20 lg:self-start">
              <div className="border-b pb-2">
                <p className="eyebrow">Availability</p>
              </div>
              <dl className="divide-y text-sm">
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="flex items-center gap-1.5 text-muted-foreground"><Download className="size-3.5" /> Downloads</dt>
                  <dd className="text-right font-medium">
                    {info.downloadLimit === null
                      ? `${pluralize(info.downloadCount, "download")} · unlimited`
                      : `${info.downloadCount} of ${info.downloadLimit} used`}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Available until</dt>
                  <dd className="text-right font-medium">{formatDate(info.expiresAt)}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Access</dt>
                  <dd className="font-medium">{info.hasPassword ? "Password required" : "Public link"}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Uploaded</dt>
                  <dd className="text-right font-medium">{formatDate(info.createdAt)}</dd>
                </div>
              </dl>
              <p className="flex items-start gap-2 border-l-2 border-border pl-3 text-[11px] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
                This is a public page. It cannot delete, modify, or add files.
              </p>
              <p className="flex items-start gap-2 border-l-2 border-warning/50 pl-3 text-[11px] leading-relaxed text-muted-foreground">
                <KeyRound className="mt-0.5 size-3.5 shrink-0 text-warning" />
                Only the uploader has the private management link.
              </p>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

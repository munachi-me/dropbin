"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Download, KeyRound, Link2, Loader2, Lock, ShieldCheck } from "lucide-react";
import { DownloadPanel } from "@/components/share/download-panel";
import { formatBytes, formatDate, pluralize } from "@/lib/utils";
import { verifyShareEndpoint } from "@/lib/share-endpoints";
import type { PublicShareInfo, PublicShareReason } from "@/lib/types";

const errorMessages: Record<string, string> = {
  PASSWORD_REQUIRED: "Enter the password to continue.",
  INVALID_PASSWORD: "Incorrect password.",
  RATE_LIMITED: "Too many attempts. Wait a few minutes and try again.",
  LINK_EXPIRED: "This link has expired.",
  LINK_REVOKED: "This link has been revoked.",
  LINK_DELETED: "This link is no longer available.",
  DOWNLOAD_LIMIT_REACHED: "This link has reached its download limit.",
  GONE: "This file is no longer available.",
  LINK_NOT_FOUND: "This link has expired or doesn't exist.",
  DOWNLOAD_FAILED: "The download could not be started. Try again.",
};

const unavailableCopy: Record<PublicShareReason, { title: string; description: string }> = {
  expired: {
    title: "This link has expired",
    description: "The uploader set an expiration time and it has passed. Ask them for a new link.",
  },
  revoked: {
    title: "This link was revoked",
    description: "The uploader turned off public sharing for this upload.",
  },
  limit_reached: {
    title: "Download limit reached",
    description: "This link has reached its download limit. No more downloads are available.",
  },
  deleted: {
    title: "This link is no longer available",
    description: "The uploader deleted the files, or the upload was removed.",
  },
  empty: {
    title: "No file available",
    description: "There is no active file behind this link.",
  },
  missing: {
    title: "This link has expired or doesn't exist.",
    description: "The link may have expired, been removed, or may never have existed. Ask the uploader for a new link.",
  },
};

function verificationFallback(status: number): string {
  if (status === 404) return "This link has expired or doesn't exist.";
  if (status === 410) return "This link is no longer available.";
  if (status === 429) return "Too many attempts. Wait a few minutes and try again.";
  if (status >= 500) return "The server could not verify the password. Try again.";
  return "The password could not be verified.";
}

function extensionLabel(name: string): string {
  const parts = name.split(".");
  return (parts.length > 1 ? parts.pop()! : "file").slice(0, 4).toUpperCase();
}

function LockedShare({
  info,
  errorCode,
}: {
  info: PublicShareInfo;
  errorCode?: string;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    errorCode ? errorMessages[errorCode] ?? null : null,
  );
  const [pending, setPending] = useState(false);
  const [unlocked, setUnlocked] = useState<{ info: PublicShareInfo; unlockToken: string | null } | null>(null);

  async function unlock() {
    setError(null);
    if (!password) {
      setError("Enter the password to continue.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch(verifyShareEndpoint(info.kind, info.token), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            error?: { message?: string };
            info?: PublicShareInfo;
            unlockToken?: string | null;
          }
        | null;
      if (!response.ok || !body?.info) {
        setError(body?.error?.message ?? verificationFallback(response.status));
        return;
      }
      setUnlocked({ info: body.info, unlockToken: body.unlockToken ?? null });
      setPassword("");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (unlocked) {
    return <UnlockedShare info={unlocked.info} unlockToken={unlocked.unlockToken} />;
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-lg">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <Link href="/drop" className="hover:text-foreground">Workspace</Link>
          <span>/</span>
          <span>Recipient view</span>
        </div>

        <div className="mt-4 border bg-card p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-primary">
              <Link2 className="size-3" />
              {info.kind === "collection" ? "Shared collection" : "Shared file"}
            </span>
            <span className="badge badge-warning">
              <Lock className="size-3" />
              Password protected
            </span>
          </div>
          <div className="mx-auto mt-8 grid size-12 place-items-center rounded-[3px] bg-muted text-muted-foreground">
            <Lock className="size-6" />
          </div>
          <h1 className="mt-4 text-center text-2xl font-semibold tracking-tight">Password required</h1>
          <p className="mx-auto mt-2 max-w-sm text-center text-sm leading-relaxed text-muted-foreground">
            This {info.kind === "collection" ? "collection" : "file"} is protected. Enter the password shared with you to
            reveal its details and download it.
          </p>

          {error ? (
            <div role="alert" className="mt-5 flex items-start gap-2 border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </div>
          ) : null}

          <form
            className="mt-5 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void unlock();
            }}
          >
            <label htmlFor="unlock-password" className="label flex items-center gap-2">
              <KeyRound className="size-3.5 text-muted-foreground" />
              Password
            </label>
            <input
              id="unlock-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input"
              autoComplete="current-password"
              autoFocus
              placeholder="Enter the password shared with you"
            />
            <button type="submit" className="btn btn-primary w-full" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
              {pending ? "Unlocking…" : "Unlock"}
            </button>
          </form>

          <p className="mt-4 flex items-start justify-center gap-1.5 text-center text-[11px] leading-relaxed text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
            File names, sizes and contents stay hidden until the password is verified. Reloading this page locks it again.
          </p>
        </div>
      </div>
    </div>
  );
}

function UnlockedShare({
  info,
  unlockToken,
}: {
  info: PublicShareInfo;
  unlockToken: string | null;
}) {
  const unavailable = !info.available || info.files.length === 0;
  const copy = unavailableCopy[info.reason ?? "empty"] ?? unavailableCopy.empty;
  const title = info.kind === "file" ? "Shared file" : "Shared collection";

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
              <span className="badge badge-success">
                <ShieldCheck className="size-3" />
                Unlocked for this page
              </span>
            ) : null}
            {unavailable ? <span className="badge badge-danger">Unavailable</span> : null}
          </div>
          <h1 className="mt-3 break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            {unavailable ? copy.title : info.title ?? "Shared file"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {unavailable
              ? copy.description
              : info.kind === "collection"
                ? `${pluralize(info.files.length, "file")} · ${formatBytes(info.totalBytes)}`
                : info.files[0]
                  ? `${formatBytes(info.files[0].size)} · ${info.files[0].mimeType}`
                  : "File details are unavailable"}
          </p>
        </header>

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
              {info.kind === "file" && info.files[0] ? (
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
              <DownloadPanel kind={info.kind} token={info.token} files={info.files} unlockToken={unlockToken} />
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
                  <dd className="text-right font-medium">{info.expiresAt ? formatDate(info.expiresAt) : "Unavailable"}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Access</dt>
                  <dd className="font-medium">{info.hasPassword ? "Password required" : "Public link"}</dd>
                </div>
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-muted-foreground">Uploaded</dt>
                  <dd className="text-right font-medium">{info.createdAt ? formatDate(info.createdAt) : "Unavailable"}</dd>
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

export function SharePage({
  info,
  errorCode,
}: {
  info: PublicShareInfo;
  errorCode?: string;
}) {
  if (info.locked) return <LockedShare info={info} errorCode={errorCode} />;

  const unavailable = !info.available || info.files.length === 0;
  if (unavailable) {
    const copy = unavailableCopy[info.reason ?? "empty"] ?? unavailableCopy.empty;
    return (
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mx-auto max-w-lg border border-dashed bg-card/50 p-8 text-center sm:p-12">
          <AlertCircle className="mx-auto size-6 text-muted-foreground" />
          <h1 className="mt-4 text-2xl font-semibold">{copy.title}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
          {errorCode && errorCode !== "LINK_NOT_FOUND" && errorMessages[errorCode] ? (
            <p role="alert" className="mt-4 text-sm text-destructive">
              {errorMessages[errorCode]}
            </p>
          ) : null}
          <Link href="/drop" className="btn btn-secondary mt-5">Upload a new file</Link>
        </div>
      </div>
    );
  }

  return <UnlockedShare info={info} unlockToken={null} />;
}

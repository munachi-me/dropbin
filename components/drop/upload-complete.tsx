"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, ExternalLink, KeyRound, Link2, QrCode, RefreshCw } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { QrCode as QrCodeCanvas } from "@/components/ui/qr-code";
import { formatBytes, formatDate } from "@/lib/utils";

export interface CompletionResult {
  uploadId: string;
  shareLinks: Array<{ id: string; kind: "file" | "collection"; url: string; token: string; fileId: string | null }>;
  files: Array<{ id: string; name: string; size: number; type: string }>;
  expiresAt: string;
  managementExpiresAt: string;
}

export function UploadComplete({
  result,
  manageUrl,
  planName,
  mode,
  downloadLimit,
  passwordProtected,
  onReset,
}: {
  result: CompletionResult;
  manageUrl: string;
  planName: string;
  mode: "individual" | "collection";
  downloadLimit: number | null;
  passwordProtected: boolean;
  onReset: () => void;
}) {
  const [showQr, setShowQr] = useState(false);
  const primary = result.shareLinks[0];
  const totalBytes = result.files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="mx-auto max-w-5xl animate-slide-up space-y-5">
      <div className="border-b pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge badge-success">Upload complete</span>
          <span className="badge badge-muted">{mode === "collection" ? "Collection" : "Single file"}</span>
        </div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">Two links. Different jobs.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Send the public link to recipients. Save the private management link for yourself. The management link will not
          be shown again.
        </p>
      </div>

      <section className="border bg-card p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-[3px] bg-primary text-primary-foreground">
              <Link2 className="size-4" />
            </span>
            <div>
              <p className="eyebrow text-primary">01 / Public download link</p>
              <h2 className="mt-0.5 text-lg font-semibold">For recipients</h2>
            </div>
          </div>
          <span className="badge badge-primary self-start sm:self-auto">{mode === "collection" ? "Collection" : "Single file"}</span>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={primary?.url ?? ""}
            className="input mono flex-1 text-xs"
            aria-label="Public download link"
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="flex gap-2">
            <CopyButton value={primary?.url ?? ""} label="Copy link" />
            <button type="button" className="btn btn-secondary" onClick={() => setShowQr((value) => !value)}>
              <QrCode className="size-4" />
              QR code
            </button>
          </div>
        </div>
        {primary ? (
          <Link href={`/${primary.kind === "collection" ? "c" : "s"}/${primary.token}`} target="_blank" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium underline decoration-border underline-offset-4 hover:decoration-primary">
            Open public page
            <ExternalLink className="size-3.5" />
          </Link>
        ) : null}
        {showQr && primary ? (
          <div className="mt-4 flex flex-col items-start gap-3 border bg-muted/20 p-4 sm:flex-row sm:items-center">
            <QrCodeCanvas value={primary.url} />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Scan to open the public download page. The QR code contains the same public link shown above.
            </p>
          </div>
        ) : null}

        <dl className="mt-5 grid border-y text-sm sm:grid-cols-3">
          <div className="border-b px-0 py-3 sm:border-b-0 sm:border-r sm:pr-4">
            <dt className="eyebrow">Files</dt>
            <dd className="mt-1 font-medium">{result.files.length}</dd>
          </div>
          <div className="border-b px-0 py-3 sm:border-b-0 sm:border-r sm:px-4">
            <dt className="eyebrow">Total size</dt>
            <dd className="mt-1 font-medium">{formatBytes(totalBytes)}</dd>
          </div>
          <div className="py-3 sm:pl-4">
            <dt className="eyebrow">Available until</dt>
            <dd className="mt-1 font-medium">{formatDate(result.expiresAt)}</dd>
          </div>
        </dl>

        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
          <span className="badge badge-muted">Plan: {planName}</span>
          <span className="badge badge-muted">
            {downloadLimit === null ? "Unlimited downloads" : `${downloadLimit} download${downloadLimit === 1 ? "" : "s"}`}
          </span>
          {passwordProtected ? <span className="badge badge-muted">Password protected</span> : null}
        </div>

        <ul className="mt-4 divide-y border-y">
          {result.files.map((file) => (
            <li key={file.id} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="mono w-9 text-[9px] text-muted-foreground">{(file.name.split(".").pop() ?? "file").slice(0, 4).toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="mono text-[10px] text-muted-foreground">{formatBytes(file.size)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="border border-warning/30 bg-warning/5 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-8 place-items-center rounded-[3px] bg-warning text-warning-foreground">
              <KeyRound className="size-4" />
            </span>
            <div>
              <p className="eyebrow text-warning">02 / Private management link</p>
              <h2 className="mt-0.5 text-lg font-semibold">Only for you</h2>
            </div>
          </div>
          <span className="badge badge-warning self-start sm:self-auto">Do not share</span>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            readOnly
            value={manageUrl}
            className="input mono flex-1 text-xs"
            aria-label="Private management link"
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="flex gap-2">
            <CopyButton value={manageUrl} label="Copy management link" />
            <Link href={manageUrl} className="btn btn-secondary">
              Open
              <ArrowUpRight className="size-4" />
            </Link>
          </div>
        </div>

        <div className="mt-4 border-l-2 border-warning bg-warning/5 px-4 py-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            This private link lets you manage your uploaded files. You can delete files or add more files to the collection,
            but you cannot change the original upload settings. Save it now: it will not be shown again. It expires on{" "}
            <span className="font-medium text-foreground">{formatDate(result.managementExpiresAt)}</span>.
          </p>
        </div>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
          Anyone with this link can delete files or add files. Do not send it to recipients.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" onClick={onReset} className="btn btn-primary">
          <RefreshCw className="size-4" />
          Upload something else
        </button>
        <Link href="/" className="btn btn-secondary">
          Back to home
        </Link>
        {mode === "collection" ? (
          <span className="ml-auto text-xs text-muted-foreground">
            The public collection link will show files added later.
          </span>
        ) : null}
      </div>
    </div>
  );
}

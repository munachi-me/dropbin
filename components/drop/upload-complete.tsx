"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ExternalLink,
  Files,
  FolderOpen,
  KeyRound,
  Link2,
  QrCode,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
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
    <div className="mx-auto max-w-3xl animate-slide-up">
      <div className="text-center">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-success/10 text-success">
          <CheckCircle2 className="size-7" />
        </div>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Your upload is ready</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Two links were created. The public link is for recipients. The private management link is only for you.
        </p>
      </div>

      <section className="mt-8 overflow-hidden rounded-2xl border border-primary/30 bg-primary/5">
        <div className="flex flex-col gap-3 border-b border-primary/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Link2 className="size-4.5" />
            </span>
            <div>
              <h2 className="font-semibold">Public download link</h2>
              <p className="text-xs text-muted-foreground">Share this with recipients</p>
            </div>
          </div>
          <span className="badge badge-primary self-start sm:self-auto">{mode === "collection" ? "Collection" : "Single file"}</span>
        </div>
        <div className="p-5">
          <div className="flex flex-col gap-2 sm:flex-row">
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
            <Link href={`/s/${primary.token}`} target="_blank" className="link mt-3 inline-flex items-center gap-1.5 text-sm">
              Open public page
              <ExternalLink className="size-3.5" />
            </Link>
          ) : null}
          {showQr && primary ? (
            <div className="mt-4 flex flex-col items-start gap-3 rounded-xl border bg-background p-4 sm:flex-row sm:items-center">
              <QrCodeCanvas value={primary.url} />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Scan to open the public download page. The QR code contains the same public link shown above.
              </p>
            </div>
          ) : null}

          <div className="mt-5 grid gap-3 border-t pt-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Files</p>
              <p className="mt-0.5 font-medium">{result.files.length}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total size</p>
              <p className="mt-0.5 font-medium">{formatBytes(totalBytes)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Available until</p>
              <p className="mt-0.5 font-medium">{formatDate(result.expiresAt)}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span className="badge badge-muted">Plan: {planName}</span>
            <span className="badge badge-muted">
              {downloadLimit === null ? "Unlimited downloads" : `${downloadLimit} download${downloadLimit === 1 ? "" : "s"}`}
            </span>
            {passwordProtected ? <span className="badge badge-muted">Password protected</span> : null}
          </div>

          <ul className="mt-4 space-y-2">
            {result.files.map((file) => (
              <li key={file.id} className="flex items-center gap-2 rounded-lg border bg-background/70 px-3 py-2 text-sm">
                <Files className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-5 overflow-hidden rounded-2xl border border-warning/40 bg-warning/5">
        <div className="flex flex-col gap-3 border-b border-warning/25 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-lg bg-warning text-warning-foreground">
              <KeyRound className="size-4.5" />
            </span>
            <div>
              <h2 className="font-semibold">Private management link</h2>
              <p className="text-xs text-muted-foreground">Save this link. It is not shown again.</p>
            </div>
          </div>
          <span className="badge badge-warning self-start sm:self-auto">Private</span>
        </div>
        <div className="p-5">
          <div className="flex flex-col gap-2 sm:flex-row">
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
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-background/70 p-3">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              This private link lets you manage your uploaded files. You can delete files or add more files to the collection,
              but you cannot change the original upload settings. It expires on{" "}
              <span className="font-medium text-foreground">{formatDate(result.managementExpiresAt)}</span>.
            </p>
          </div>
          <div className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
            Anyone with this link can delete files or add files. Do not send it to recipients.
          </div>
        </div>
      </section>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={onReset} className="btn btn-primary">
          <RefreshCw className="size-4" />
          Upload something else
        </button>
        <Link href="/" className="btn btn-secondary">
          Back to home
        </Link>
      </div>

      {mode === "collection" ? (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <FolderOpen className="size-3.5" />
          The public collection link will show files added later from the management page.
        </p>
      ) : null}
    </div>
  );
}

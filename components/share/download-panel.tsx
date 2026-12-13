"use client";

import { useState } from "react";
import { AlertCircle, Download, Loader2, Package } from "lucide-react";
import { formatBytes } from "@/lib/utils";
import type { PublicShareFile } from "@/lib/types";

function extensionLabel(name: string): string {
  const parts = name.split(".");
  return (parts.length > 1 ? parts.pop()! : "file").slice(0, 4).toUpperCase();
}

export function DownloadPanel({
  kind,
  token,
  files,
  unlockToken,
}: {
  kind: "file" | "collection";
  token: string;
  files: PublicShareFile[];
  unlockToken: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  function submit(action: string) {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = action;
    form.style.display = "none";
    if (unlockToken) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "unlock";
      input.value = unlockToken;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  function download(action: string, key: string) {
    setError(null);
    setPending(key);
    try {
      submit(action);
      window.setTimeout(() => setPending(null), 1200);
    } catch {
      setError("The download could not be started. Please try again.");
      setPending(null);
    }
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="space-y-5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {kind === "file" ? (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => download(`/api/s/${token}/download`, "file")}
          disabled={pending !== null || files.length === 0}
        >
          {pending === "file" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {pending === "file" ? "Preparing download…" : `Download ${files[0] ? formatBytes(files[0].size) : ""}`}
        </button>
      ) : (
        <>
          <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <Package className="size-4 text-primary" />
                Download the complete collection
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {files.length} {files.length === 1 ? "file" : "files"} · {formatBytes(totalBytes)} · ZIP archive
              </p>
            </div>
            <button
              type="button"
              className="btn btn-primary shrink-0"
              onClick={() => download(`/api/c/${token}/download-all`, "all")}
              disabled={pending !== null || files.length === 0}
            >
              {pending === "all" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {pending === "all" ? "Preparing…" : "Download all"}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between border-b pb-2">
              <p className="eyebrow">Files</p>
              <p className="mono text-[10px] text-muted-foreground">{files.length}</p>
            </div>
            <ul className="divide-y">
              {files.map((file) => (
                <li key={file.id} className="flex items-center gap-3 py-3">
                  <span className="file-glyph mono text-[9px]">{extensionLabel(file.name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatBytes(file.size)} · {file.mimeType}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm shrink-0"
                    onClick={() => download(`/api/c/${token}/files/${file.id}/download`, file.id)}
                    disabled={pending !== null}
                    aria-label={`Download ${file.name}`}
                  >
                    {pending === file.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                    Download
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

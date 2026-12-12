"use client";

import { useState } from "react";
import {
  AlertCircle,
  Code2,
  Download,
  File as FileIcon,
  FileArchive,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Music,
  Package,
  Video,
} from "lucide-react";
import { fileKind, formatBytes } from "@/lib/utils";
import type { PublicShareFile } from "@/lib/types";

function iconFor(name: string, mime: string) {
  const kind = fileKind(name, mime);
  if (kind === "image") return ImageIcon;
  if (kind === "video") return Video;
  if (kind === "audio") return Music;
  if (kind === "pdf" || kind === "document") return FileText;
  if (kind === "archive") return FileArchive;
  if (kind === "code") return Code2;
  return FileIcon;
}

export function DownloadPanel({
  kind,
  token,
  files,
  hasPassword,
}: {
  kind: "file" | "collection";
  token: string;
  files: PublicShareFile[];
  hasPassword: boolean;
}) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  function submit(action: string) {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = action;
    form.style.display = "none";
    if (hasPassword) {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "password";
      input.value = password;
      form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  async function download(action: string, key: string) {
    setError(null);
    if (hasPassword && password.length === 0) {
      setError("Enter the password to download.");
      return;
    }
    setPending(key);
    try {
      if (hasPassword) {
        const response = await fetch(`/api/${kind}/${token}/verify`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
          setError(body?.error?.message ?? "The password could not be verified.");
          setPending(null);
          return;
        }
      }
      submit(action);
      window.setTimeout(() => setPending(null), 600);
    } catch {
      setError("Network error. Please try again.");
      setPending(null);
    }
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

  return (
    <div className="space-y-4">
      {hasPassword ? (
        <div className="space-y-1.5">
          <label htmlFor="download-password" className="label flex items-center gap-2">
            <Lock className="size-4 text-muted-foreground" />
            Password
          </label>
          <input
            id="download-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="input"
            autoComplete="current-password"
            placeholder="Enter the password shared with you"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (kind === "collection") void download(`/api/c/${token}/download-all`, "all");
                else void download(`/api/s/${token}/download`, "file");
              }
            }}
          />
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {kind === "file" ? (
        <button
          type="button"
          className="btn btn-primary w-full sm:w-auto"
          onClick={() => void download(`/api/s/${token}/download`, "file")}
          disabled={pending !== null || files.length === 0}
        >
          {pending === "file" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          {pending === "file" ? "Preparing download…" : `Download ${files[0] ? formatBytes(files[0].size) : ""}`}
        </button>
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-xl border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium">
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
              onClick={() => void download(`/api/c/${token}/download-all`, "all")}
              disabled={pending !== null || files.length === 0}
            >
              {pending === "all" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {pending === "all" ? "Preparing…" : "Download all"}
            </button>
          </div>

          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {files.map((file) => {
              const Icon = iconFor(file.name, file.mimeType);
              return (
                <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatBytes(file.size)} · {file.mimeType}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm shrink-0"
                    onClick={() => void download(`/api/c/${token}/files/${file.id}/download`, file.id)}
                    disabled={pending !== null}
                    aria-label={`Download ${file.name}`}
                  >
                    {pending === file.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
                    Download
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

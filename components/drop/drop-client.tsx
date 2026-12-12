"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { UploadComplete, type CompletionResult } from "@/components/drop/upload-complete";
import { cn, extensionOf, formatBytes, hoursLabel, pluralize } from "@/lib/utils";
import type { PlanRecord, UploadItem } from "@/lib/types";

type Phase = "idle" | "initializing" | "uploading" | "partial" | "completing" | "complete";
type QueueStatus = "queued" | "uploading" | "success" | "error" | "cancelled";

interface QueueItem {
  key: string;
  file: File;
  status: QueueStatus;
  progress: number;
  error?: string;
  serverId?: string;
  target?: UploadItem["upload"];
}

interface InitResponse {
  uploadId: string;
  uploadSecret: string;
  manageUrl: string;
  managementExpiresAt: string;
  files: UploadItem[];
  shareLinks: Array<{ id: string; kind: "file" | "collection"; url: string; token: string; fileId: string | null }>;
}

interface CompleteResponse {
  uploadId: string;
  shareLinks: Array<{ id: string; kind: "file" | "collection"; url: string; token: string; fileId: string | null }>;
  files: Array<{ id: string; name: string; size: number; type: string }>;
  expiresAt: string;
  managementExpiresAt: string;
}

interface SessionInfo {
  uploadId: string;
  uploadSecret: string;
  manageUrl: string;
  managementExpiresAt: string;
}

class ClientApiError extends Error {
  details?: Array<{ fileId?: string; name?: string; message: string }>;
  constructor(message: string, details?: Array<{ fileId?: string; name?: string; message: string }>) {
    super(message);
    this.details = details;
  }
}

async function api<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => null)) as
    | { error?: { message?: string; details?: Array<{ fileId?: string; name?: string; message: string }> } }
    | null;
  if (!response.ok) {
    throw new ClientApiError(data?.error?.message ?? "The request could not be completed.", data?.error?.details);
  }
  return data as T;
}

function browserUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${window.location.origin}${parsed.pathname}`;
  } catch {
    return url;
  }
}

function preferredExpiration(plan: PlanRecord): number {
  if (plan.allowedExpirationHours.includes(plan.defaultExpirationHours)) return plan.defaultExpirationHours;
  return plan.allowedExpirationHours[0] ?? 1;
}

function preferredDownloadLimit(plan: PlanRecord): number | null {
  if (plan.downloadLimits.includes(0)) return null;
  return plan.downloadLimits.length ? Math.max(...plan.downloadLimits) : null;
}


export function DropClient({
  plans,
  initialPlanSlug,
  blockedExtensions,
}: {
  plans: PlanRecord[];
  initialPlanSlug: string;
  blockedExtensions: string[];
}) {
  const { toast } = useToast();
  const plan = plans.find((item) => item.slug === initialPlanSlug) ?? plans[0];
  const [planSlug, setPlanSlug] = useState(plan?.slug ?? "");
  const activePlan = plans.find((item) => item.slug === planSlug) ?? plan;
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<"individual" | "collection">("individual");
  const [expirationHours, setExpirationHours] = useState(activePlan ? preferredExpiration(activePlan) : 24);
  const [downloadLimit, setDownloadLimit] = useState<number | null>(
    activePlan ? preferredDownloadLimit(activePlan) : null,
  );
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [collectionName, setCollectionName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [result, setResult] = useState<CompleteResponse | null>(null);
  const [dragging, setDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<QueueItem[]>([]);
  const resultsRef = useRef(new Map<string, { success: boolean; serverId?: string }>());
  const xhrsRef = useRef(new Map<string, XMLHttpRequest>());
  const cancelledRef = useRef(false);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    if (phase !== "uploading" && phase !== "initializing" && phase !== "completing") return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  const totalBytes = useMemo(() => queue.reduce((sum, item) => sum + item.file.size, 0), [queue]);
  const uploadedBytes = useMemo(
    () =>
      queue.reduce(
        (sum, item) =>
          sum + (item.status === "success" ? item.file.size : item.file.size * Math.min(1, Math.max(0, item.progress))),
        0,
      ),
    [queue],
  );
  const overallProgress = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;
  const failedCount = queue.filter((item) => item.status === "error").length;
  const successCount = queue.filter((item) => item.status === "success").length;
  const busy = phase === "initializing" || phase === "uploading" || phase === "completing";

  function patchItem(key: string, patch: Partial<QueueItem>) {
    setQueue((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function addFiles(incoming: FileList | File[]) {
    if (!activePlan) return;
    if (busy) {
      toast({ title: "An upload is in progress", description: "Wait for it to finish or cancel it first.", variant: "info" });
      return;
    }
    if (phase === "complete") return;
    const files = Array.from(incoming);
    const accepted: QueueItem[] = [];
    const rejected: string[] = [];
    const current = queueRef.current;
    let count = current.length;
    let bytes = current.reduce((sum, item) => sum + item.file.size, 0);
    const maxFiles = activePlan.maxFilesPerUpload;
    const maxFileSize = activePlan.maxFileSizeBytes;
    const maxTotal = Math.min(
      activePlan.maxUploadSizeBytes,
      mode === "collection" ? activePlan.maxCollectionSizeBytes : activePlan.maxUploadSizeBytes,
    );

    for (const file of files) {
      if (!activePlan.features.collections && count >= 1) {
        rejected.push(`${file.name}: this plan allows one file per upload.`);
        continue;
      }
      if (count >= maxFiles) {
        rejected.push(`${file.name}: this plan allows ${maxFiles} files per upload.`);
        continue;
      }
      if (file.size === 0) {
        rejected.push(`${file.name}: empty files are not accepted.`);
        continue;
      }
      if (file.size > maxFileSize) {
        rejected.push(`${file.name}: exceeds the ${formatBytes(maxFileSize)} per-file limit.`);
        continue;
      }
      const extension = extensionOf(file.name);
      if (extension && blockedExtensions.includes(extension)) {
        rejected.push(`${file.name}: .${extension} files are not allowed.`);
        continue;
      }
      if (activePlan.allowedFileTypes.length > 0 && (!extension || !activePlan.allowedFileTypes.includes(extension))) {
        rejected.push(`${file.name}: this plan accepts ${activePlan.allowedFileTypes.map((type) => `.${type}`).join(", ")}.`);
        continue;
      }
      if (bytes + file.size > maxTotal) {
        rejected.push(`${file.name}: the upload would exceed the ${formatBytes(maxTotal)} total limit.`);
        continue;
      }
      accepted.push({
        key: typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
        file,
        status: "queued",
        progress: 0,
      });
      count += 1;
      bytes += file.size;
    }

    if (accepted.length > 0) {
      setQueue((existing) => [...existing, ...accepted]);
      if (current.length + accepted.length > 1 && activePlan.features.collections) setMode("collection");
      setError(null);
    }
    if (rejected.length > 0) {
      toast({
        title: rejected.length === 1 ? "A file was not added" : `${rejected.length} files were not added`,
        description: rejected.slice(0, 3).join(" "),
        variant: "error",
      });
    }
  }

  function removeItem(key: string) {
    const item = queueRef.current.find((entry) => entry.key === key);
    if (!item || item.status === "uploading") return;
    xhrsRef.current.get(key)?.abort();
    resultsRef.current.delete(key);
    const next = queueRef.current.filter((entry) => entry.key !== key);
    setQueue(next);
    queueRef.current = next;
    if (next.length === 0) {
      if (session) void abortSession(session);
      setSession(null);
      setPhase("idle");
      setError(null);
    }
  }

  function validateSettings(): string | null {
    if (!activePlan) return "No guest plan is configured.";
    if (queue.length === 0) return "Add at least one file.";
    if (queue.length > activePlan.maxFilesPerUpload) {
      return `This plan allows ${activePlan.maxFilesPerUpload} files per upload.`;
    }
    if (mode === "individual" && queue.length > 1) {
      return "Individual sharing supports one file. Choose collection sharing for multiple files.";
    }
    if (mode === "collection" && !activePlan.features.collections) {
      return "Collections are not available on this plan.";
    }
    if (!activePlan.allowedExpirationHours.includes(expirationHours)) {
      return "Choose an expiration option available on this plan.";
    }
    if (downloadLimit === null && !activePlan.downloadLimits.includes(0)) {
      return "Unlimited downloads are not available on this plan.";
    }
    if (downloadLimit !== null && !activePlan.downloadLimits.includes(downloadLimit)) {
      return "Choose a download limit available on this plan.";
    }
    if (passwordEnabled && password.length < 6) {
      return "The password must be at least 6 characters.";
    }
    if (passwordEnabled && !activePlan.features.passwordProtection) {
      return "Password protection is not available on this plan.";
    }
    const maxTotal = Math.min(
      activePlan.maxUploadSizeBytes,
      mode === "collection" ? activePlan.maxCollectionSizeBytes : activePlan.maxUploadSizeBytes,
    );
    if (totalBytes > maxTotal) {
      return `This upload is ${formatBytes(totalBytes)}. The plan limit is ${formatBytes(maxTotal)}.`;
    }
    return null;
  }

  async function uploadOne(item: QueueItem): Promise<void> {
    if (!item.target) throw new Error("No upload target was provided.");
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrsRef.current.set(item.key, xhr);
      xhr.open("POST", item.target!.url, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) patchItem(item.key, { progress: event.loaded / event.total });
      };
      xhr.onload = () => {
        xhrsRef.current.delete(item.key);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve();
        } else {
          reject(new Error(`Storage rejected the upload (HTTP ${xhr.status}).`));
        }
      };
      xhr.onerror = () => {
        xhrsRef.current.delete(item.key);
        reject(new Error("Network error while uploading."));
      };
      xhr.onabort = () => {
        xhrsRef.current.delete(item.key);
        reject(new DOMException("Upload cancelled", "AbortError"));
      };
      const form = new FormData();
      for (const [name, value] of Object.entries(item.target!.fields)) form.append(name, String(value));
      form.append("file", item.file);
      xhr.send(form);
    });
  }

  async function runUploads(items: QueueItem[]) {
    let cursor = 0;
    const worker = async () => {
      while (!cancelledRef.current) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) return;
        const item = items[index];
        if (!item.target || !item.serverId) {
          resultsRef.current.set(item.key, { success: false });
          patchItem(item.key, { status: "error", error: "This file has no upload target." });
          continue;
        }
        patchItem(item.key, { status: "uploading", progress: 0, error: undefined });
        try {
          await uploadOne(item);
          resultsRef.current.set(item.key, { success: true, serverId: item.serverId });
          patchItem(item.key, { status: "success", progress: 1 });
        } catch (uploadError) {
          if (uploadError instanceof DOMException && uploadError.name === "AbortError") return;
          resultsRef.current.set(item.key, { success: false });
          patchItem(item.key, {
            status: "error",
            error: uploadError instanceof Error ? uploadError.message : "Upload failed.",
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, items.length) }, () => worker()));
  }

  async function finishUpload(currentSession: SessionInfo, successful: QueueItem[]) {
    setPhase("completing");
    setError(null);
    try {
      const completed = await api<CompleteResponse>("/api/uploads/complete", {
        uploadId: currentSession.uploadId,
        uploadSecret: currentSession.uploadSecret,
        fileIds: successful.map((item) => item.serverId).filter(Boolean),
      });
      setResult({ ...completed, managementExpiresAt: currentSession.managementExpiresAt });
      setPhase("complete");
    } catch (completeError) {
      if (completeError instanceof ClientApiError && completeError.details?.length) {
        const byFile = new Map(completeError.details.map((detail) => [detail.fileId, detail.message]));
        for (const item of queueRef.current) {
          if (item.serverId && byFile.has(item.serverId)) resultsRef.current.set(item.key, { success: false });
        }
        setQueue((current) =>
          current.map((item) =>
            item.serverId && byFile.has(item.serverId)
              ? { ...item, status: "error", error: byFile.get(item.serverId) }
              : item,
          ),
        );
      }
      setError(completeError instanceof Error ? completeError.message : "The upload could not be completed.");
      setPhase("partial");
    }
  }

  async function completeIfReady(currentSession: SessionInfo, items: QueueItem[]) {
    const failed = items.filter((item) => !resultsRef.current.get(item.key)?.success);
    if (failed.length > 0) {
      setPhase("partial");
      setError(`${failed.length} ${failed.length === 1 ? "file needs" : "files need"} attention before the upload can be completed.`);
      return;
    }
    await finishUpload(
      currentSession,
      items.filter((item) => resultsRef.current.get(item.key)?.success),
    );
  }

  async function handleStart() {
    const validation = validateSettings();
    if (validation) {
      setError(validation);
      return;
    }
    if (!activePlan) return;
    cancelledRef.current = false;
    resultsRef.current.clear();
    setError(null);
    setPhase("initializing");
    try {
      const init = await api<InitResponse>("/api/uploads/init", {
        planSlug: activePlan.slug,
        files: queue.map((item) => ({ name: item.file.name, size: item.file.size, type: item.file.type || "application/octet-stream" })),
        settings: {
          mode,
          collectionName: mode === "collection" ? collectionName.trim() || undefined : undefined,
          expirationHours,
          downloadLimit,
          password: passwordEnabled ? password : undefined,
        },
      });
      const prepared: QueueItem[] = queue.map((item, index) => {
        const server = init.files[index];
        if (!server) {
          return { ...item, status: "error", error: "The server did not return an upload target." };
        }
        return { ...item, serverId: server.id, target: server.upload, status: "queued", progress: 0, error: undefined };
      });
      setQueue(prepared);
      queueRef.current = prepared;
      const currentSession: SessionInfo = {
        uploadId: init.uploadId,
        uploadSecret: init.uploadSecret,
        manageUrl: browserUrl(init.manageUrl),
        managementExpiresAt: init.managementExpiresAt,
      };
      if (cancelledRef.current) {
        await abortSession(currentSession);
        setPhase("idle");
        return;
      }
      setSession(currentSession);
      setPhase("uploading");
      await runUploads(prepared);
      if (cancelledRef.current) return;
      await completeIfReady(currentSession, prepared);
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "The upload could not be started.");
      setPhase("idle");
    }
  }

  async function handleRetryFailed() {
    if (!session) return;
    const failed = queueRef.current.filter((item) => item.status === "error" && item.target);
    if (failed.length === 0) return;
    cancelledRef.current = false;
    setError(null);
    setPhase("uploading");
    for (const item of failed) {
      resultsRef.current.delete(item.key);
      patchItem(item.key, { status: "queued", progress: 0, error: undefined });
    }
    const retryItems = failed.map((item) => ({ ...item, status: "queued" as QueueStatus, progress: 0, error: undefined }));
    await runUploads(retryItems);
    if (cancelledRef.current) return;
    await completeIfReady(session, queueRef.current);
  }

  async function handleRetryOne(key: string) {
    if (!session) return;
    const item = queueRef.current.find((entry) => entry.key === key);
    if (!item?.target) return;
    cancelledRef.current = false;
    resultsRef.current.delete(key);
    patchItem(key, { status: "queued", progress: 0, error: undefined });
    setPhase("uploading");
    await runUploads([{ ...item, status: "queued", progress: 0, error: undefined }]);
    if (cancelledRef.current) return;
    await completeIfReady(session, queueRef.current);
  }

  async function handleFinishSuccessful() {
    if (!session) return;
    const successful = queueRef.current.filter(
      (item) => resultsRef.current.get(item.key)?.success && item.serverId,
    );
    if (successful.length === 0) {
      toast({ title: "No uploaded files", description: "Retry a failed file before finishing.", variant: "error" });
      return;
    }
    await finishUpload(session, successful);
  }

  async function abortSession(currentSession: SessionInfo) {
    try {
      await fetch("/api/uploads/abort", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId: currentSession.uploadId, uploadSecret: currentSession.uploadSecret }),
      });
    } catch {
      // The session expires on its own if the abort request cannot reach the server.
    }
  }

  function handleCancel() {
    cancelledRef.current = true;
    xhrsRef.current.forEach((xhr) => xhr.abort());
    xhrsRef.current.clear();
    resultsRef.current.clear();
    if (session) void abortSession(session);
    setSession(null);
    setQueue((current) =>
      current.map((item) => ({ ...item, status: "queued", progress: 0, error: undefined, serverId: undefined, target: undefined })),
    );
    setPhase("idle");
    setError(null);
    toast({ title: "Upload cancelled", description: "The upload session was abandoned.", variant: "info" });
  }

  function resetAll() {
    cancelledRef.current = true;
    xhrsRef.current.forEach((xhr) => xhr.abort());
    xhrsRef.current.clear();
    resultsRef.current.clear();
    setQueue([]);
    setSession(null);
    setResult(null);
    setPhase("idle");
    setError(null);
    setPasswordEnabled(false);
    setPassword("");
    setCollectionName("");
    setMode("individual");
    if (activePlan) {
      setExpirationHours(preferredExpiration(activePlan));
      setDownloadLimit(preferredDownloadLimit(activePlan));
    }
  }

  function changePlan(slug: string) {
    const next = plans.find((item) => item.slug === slug);
    if (!next || busy) return;
    setPlanSlug(slug);
    setQueue([]);
    queueRef.current = [];
    resultsRef.current.clear();
    setSession(null);
    setResult(null);
    setPhase("idle");
    setError(null);
    setMode("individual");
    setExpirationHours(preferredExpiration(next));
    setDownloadLimit(preferredDownloadLimit(next));
    setPasswordEnabled(false);
    setPassword("");
    toast({ title: `Plan changed to ${next.name}`, description: "Review the limits and add your files again.", variant: "info" });
  }

  if (!activePlan) {
    return (
      <div className="mx-auto max-w-xl border p-6">
        <AlertCircle className="size-5 text-warning" />
        <h2 className="mt-3 text-lg font-semibold">Uploads are unavailable</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          No eligible guest plan is available for this deployment. An administrator needs to enable one before files can
          be accepted.
        </p>
      </div>
    );
  }

  if (phase === "complete" && result && session) {
    return (
      <UploadComplete
        result={result as CompletionResult}
        manageUrl={session.manageUrl}
        planName={activePlan.name}
        mode={mode}
        downloadLimit={downloadLimit}
        passwordProtected={passwordEnabled}
        onReset={resetAll}
      />
    );
  }

  const maxTotal = Math.min(
    activePlan.maxUploadSizeBytes,
    mode === "collection" ? activePlan.maxCollectionSizeBytes : activePlan.maxUploadSizeBytes,
  );

  function fileLabel(name: string) {
    return (extensionOf(name) || "file").toUpperCase().slice(0, 4);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
      <div className="space-y-5">
        <div className="flex items-end justify-between gap-3 border-b pb-3">
          <div>
            <p className="eyebrow">Queue</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Files to send</h2>
          </div>
          <span className="mono text-[11px] text-muted-foreground">
            {queue.length} / {activePlan.maxFilesPerUpload}
          </span>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => !busy && inputRef.current?.click()}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && !busy) inputRef.current?.click();
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!busy && event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
          }}
          className={cn(
            "relative flex cursor-pointer flex-col gap-3 overflow-hidden border border-dashed p-4 transition-colors sm:flex-row sm:items-center sm:p-5",
            dragging ? "border-primary bg-primary/5" : "hover:border-primary/60 hover:bg-muted/20",
            busy && "pointer-events-none opacity-60",
          )}
          aria-label="Add files to upload"
        >
          {dragging ? (
            <span className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-primary/10 text-sm font-semibold text-primary">
              Release to add files
            </span>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            multiple={activePlan.features.collections}
            className="sr-only"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = "";
            }}
          />
          <span className="grid size-10 shrink-0 place-items-center rounded-[3px] border bg-muted/60 text-primary">
            <UploadCloud className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Drop files here, or browse</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {pluralize(activePlan.maxFilesPerUpload, "file")} max · {formatBytes(activePlan.maxFileSizeBytes)} per file ·{" "}
              {formatBytes(maxTotal)} per upload
            </p>
          </div>
          <span className="btn btn-secondary btn-sm shrink-0 self-start sm:self-auto">Choose files</span>
        </div>

        {error ? (
          <div role="alert" className="flex items-start gap-2.5 border border-destructive/30 bg-destructive/5 p-3.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div className="flex-1">
              <p className="font-medium">Upload needs attention</p>
              <p className="mt-0.5 text-xs leading-relaxed">{error}</p>
            </div>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss error" className="rounded p-1 hover:bg-destructive/10">
              <X className="size-4" />
            </button>
          </div>
        ) : null}

        {queue.length > 0 ? (
          <div className="border">
            <div className="flex items-center justify-between gap-3 border-b px-3 py-2.5">
              <div>
                <p className="text-sm font-medium">
                  {pluralize(queue.length, "file")} · {formatBytes(totalBytes)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {phase === "uploading"
                    ? "Uploading to storage…"
                    : phase === "partial"
                      ? "Some files need attention"
                      : phase === "completing"
                        ? "Verifying uploaded files…"
                        : "Ready to upload"}
                </p>
              </div>
              {phase === "uploading" || phase === "initializing" ? (
                <button type="button" onClick={handleCancel} className="btn btn-secondary btn-sm">
                  <X className="size-3.5" />
                  Cancel
                </button>
              ) : null}
            </div>

            {phase !== "idle" ? (
              <div className="border-b px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Overall progress</span>
                  <span className="mono">{overallProgress}%</span>
                </div>
                <div className="mt-1.5 h-1 bg-muted">
                  <div
                    className={cn("h-full transition-[width] duration-300", phase === "partial" ? "bg-warning" : "bg-primary")}
                    style={{ width: `${overallProgress}%` }}
                  />
                </div>
              </div>
            ) : null}

            <ul className="divide-y">
              {queue.map((item) => (
                <li key={item.key} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="file-glyph mono text-[9px]">{fileLabel(item.file.name)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-medium">{item.file.name}</p>
                      {item.status === "success" ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : null}
                      {item.status === "error" ? <AlertCircle className="size-3.5 shrink-0 text-destructive" /> : null}
                      {item.status === "uploading" ? <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" /> : null}
                      {item.status === "cancelled" ? <XCircle className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{formatBytes(item.file.size)}</span>
                      <span>·</span>
                      <span>{item.file.type || "Unknown type"}</span>
                    </div>
                    {item.status === "uploading" ? (
                      <div className="mt-1.5 h-1 bg-muted">
                        <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                      </div>
                    ) : null}
                    {item.error ? <p className="mt-1 text-[11px] text-destructive">{item.error}</p> : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.status === "error" && session ? (
                      <button
                        type="button"
                        onClick={() => void handleRetryOne(item.key)}
                        className="rounded-[3px] p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={`Retry ${item.file.name}`}
                      >
                        <RotateCcw className="size-4" />
                      </button>
                    ) : null}
                    {item.status !== "uploading" ? (
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        className="rounded-[3px] p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-3 py-2.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy || queue.length >= activePlan.maxFilesPerUpload}
                className="btn btn-secondary btn-sm"
              >
                <Plus className="size-3.5" />
                Add more
              </button>
              {phase === "partial" && failedCount > 0 ? (
                <button type="button" onClick={() => void handleRetryFailed()} className="btn btn-secondary btn-sm">
                  <RotateCcw className="size-3.5" />
                  Retry failed ({failedCount})
                </button>
              ) : null}
              {phase === "partial" && successCount > 0 ? (
                <button type="button" onClick={() => void handleFinishSuccessful()} className="btn btn-primary btn-sm">
                  <CheckCircle2 className="size-3.5" />
                  Finish with {successCount} uploaded
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-2 border-t pt-4 text-[11px] text-muted-foreground sm:grid-cols-2">
          <p className="flex items-start gap-1.5">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
            Uploads go directly to private object storage.
          </p>
          <p className="flex items-start gap-1.5">
            <Lock className="mt-0.5 size-3.5 shrink-0 text-success" />
            Public pages never expose management controls.
          </p>
          <p className="flex items-start gap-1.5">
            <KeyRound className="mt-0.5 size-3.5 shrink-0 text-success" />
            A private management link is issued after completion.
          </p>
          <p className="flex items-start gap-1.5">
            <Clock3 className="mt-0.5 size-3.5 shrink-0 text-success" />
            Expired links stop working immediately.
          </p>
        </div>
      </div>

      <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start xl:border-l xl:pl-6">
        <div className="border bg-card/60 p-4">
          <div className="flex items-center justify-between gap-3 border-b pb-3">
            <div>
              <p className="eyebrow">Settings</p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight">Before upload</h2>
            </div>
            <span className="badge badge-muted">{activePlan.name}</span>
          </div>

          {plans.length > 1 ? (
            <div className="mt-4 space-y-1.5">
              <label htmlFor="plan" className="label">Plan</label>
              <select id="plan" value={planSlug} onChange={(event) => changePlan(event.target.value)} disabled={busy} className="select">
                {plans.map((item) => (
                  <option key={item.id} value={item.slug}>{item.name}</option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="mt-4 space-y-2">
            <span className="label">Sharing mode</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("individual")}
                disabled={busy || queue.length > 1}
                className={cn(
                  "border p-2.5 text-left transition-colors",
                  mode === "individual" ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                  (busy || queue.length > 1) && "cursor-not-allowed opacity-50",
                )}
              >
                <span className="text-sm font-medium">Individual</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">One file, one page</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("collection")}
                disabled={busy || !activePlan.features.collections}
                className={cn(
                  "border p-2.5 text-left transition-colors",
                  mode === "collection" ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                  (busy || !activePlan.features.collections) && "cursor-not-allowed opacity-50",
                )}
              >
                <span className="text-sm font-medium">Collection</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">One link for all</span>
              </button>
            </div>
            {mode === "collection" ? (
              <div className="space-y-1.5 pt-1">
                <label htmlFor="collection-name" className="label">
                  Collection name <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <input
                  id="collection-name"
                  value={collectionName}
                  onChange={(event) => setCollectionName(event.target.value)}
                  maxLength={120}
                  placeholder="e.g. Brand handoff"
                  className="input"
                  disabled={busy}
                />
              </div>
            ) : null}
          </div>

          <div className="mt-4 space-y-1.5">
            <label htmlFor="expiration" className="label">Expiration</label>
            <select id="expiration" value={expirationHours} onChange={(event) => setExpirationHours(Number(event.target.value))} className="select" disabled={busy}>
              {activePlan.allowedExpirationHours.map((hours) => (
                <option key={hours} value={hours}>{hoursLabel(hours)}</option>
              ))}
            </select>
            <p className="hint">
              Default {hoursLabel(activePlan.defaultExpirationHours)} · maximum {hoursLabel(activePlan.maxExpirationHours)}.
              The public link stops working at this time. Fixed after upload.
            </p>
          </div>

          <div className="mt-4 space-y-1.5">
            <label htmlFor="download-limit" className="label">Download limit</label>
            <select
              id="download-limit"
              value={downloadLimit === null ? "unlimited" : String(downloadLimit)}
              onChange={(event) => setDownloadLimit(event.target.value === "unlimited" ? null : Number(event.target.value))}
              className="select"
              disabled={busy}
            >
              {activePlan.downloadLimits.map((limit) => (
                <option key={limit} value={limit === 0 ? "unlimited" : String(limit)}>
                  {limit === 0 ? "Unlimited" : `${limit} download${limit === 1 ? "" : "s"}`}
                </option>
              ))}
            </select>
            <p className="hint">Failed or unauthorized attempts do not count.</p>
          </div>

          <div className="mt-4 space-y-2 border-t pt-4">
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <Lock className="size-3.5 text-muted-foreground" />
                Password protection
              </span>
              <input
                type="checkbox"
                checked={passwordEnabled}
                onChange={(event) => setPasswordEnabled(event.target.checked)}
                disabled={busy || !activePlan.features.passwordProtection}
                className="size-4 rounded border-input accent-primary"
              />
            </label>
            {passwordEnabled ? (
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 6 characters"
                className="input"
                autoComplete="new-password"
                disabled={busy}
              />
            ) : null}
          </div>

          <dl className="mt-5 divide-y border-y py-1 text-[11px]">
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-muted-foreground">Files</dt>
              <dd className="mono">{queue.length} / {activePlan.maxFilesPerUpload}</dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-muted-foreground">Total size</dt>
              <dd className="mono">{formatBytes(totalBytes)} / {formatBytes(maxTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2 py-1.5">
              <dt className="text-muted-foreground">Per-file limit</dt>
              <dd className="mono">{formatBytes(activePlan.maxFileSizeBytes)}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => {
              if (session) {
                const anySuccess = queueRef.current.some((item) => resultsRef.current.get(item.key)?.success);
                if (failedCount === 0 && anySuccess) void handleFinishSuccessful();
                else void handleRetryFailed();
              } else {
                void handleStart();
              }
            }}
            disabled={busy || queue.length === 0}
            className="btn btn-primary mt-4 w-full"
          >
            {phase === "initializing" ? (
              <><Loader2 className="size-4 animate-spin" />Preparing…</>
            ) : phase === "uploading" ? (
              <><Loader2 className="size-4 animate-spin" />Uploading…</>
            ) : phase === "completing" ? (
              <><Loader2 className="size-4 animate-spin" />Completing…</>
            ) : phase === "partial" && failedCount > 0 ? (
              <><RotateCcw className="size-4" />Retry failed ({failedCount})</>
            ) : phase === "partial" ? (
              <><CheckCircle2 className="size-4" />Finish upload</>
            ) : (
              <><UploadCloud className="size-4" />Upload {queue.length > 0 ? pluralize(queue.length, "file") : "files"}</>
            )}
          </button>
          <p className="mt-2 text-center text-[10px] leading-relaxed text-muted-foreground">
            Completion returns a public download link and a private management link.
          </p>
        </div>

        <div className="border bg-warning/5 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <KeyRound className="size-3.5 text-warning" />
            Keep the private link
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            It lets you delete files or add more to a collection. It cannot change expiration, download limits, or the
            password.
          </p>
        </div>
      </aside>
    </div>
  );
}

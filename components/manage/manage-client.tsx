"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  KeyRound,
  Link2,
  Link2Off,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CopyButton } from "@/components/ui/copy-button";
import { useToast } from "@/components/ui/toast";
import { cn, extensionOf, formatBytes, formatDate, pluralize } from "@/lib/utils";
import type { ManagedSession, UploadItem } from "@/lib/types";

type AddPhase = "idle" | "uploading" | "partial" | "completing";

interface AddItem {
  key: string;
  file: File;
  status: "queued" | "uploading" | "success" | "error";
  progress: number;
  error?: string;
  serverId?: string;
  target?: UploadItem["upload"];
}

const statusStyles: Record<string, string> = {
  active: "badge-success",
  pending: "badge-muted",
  expired: "badge-warning",
  deleting: "badge-warning",
  deletion_failed: "badge-danger",
  deleted: "badge-muted",
};


export function ManageClient({
  token,
  initialSession,
  blockedExtensions,
}: {
  token: string;
  initialSession: ManagedSession;
  blockedExtensions: string[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [session, setSession] = useState(initialSession);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ ids: string[]; label: string } | null>(null);
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [addQueue, setAddQueue] = useState<AddItem[]>([]);
  const [addPhase, setAddPhase] = useState<AddPhase>("idle");
  const [addError, setAddError] = useState<string | null>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const addQueueRef = useRef<AddItem[]>([]);
  const addResultsRef = useRef(new Map<string, { success: boolean; serverId?: string }>());
  const xhrsRef = useRef(new Map<string, XMLHttpRequest>());
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    addQueueRef.current = addQueue;
  }, [addQueue]);

  const publicLinks = session.shareLinks;
  const activePublicLinks = session.shareLinks.filter((link) => link.status === "active");
  const selectedAll = session.files.length > 0 && selected.length === session.files.length;
  const addBusy = addPhase === "uploading" || addPhase === "completing";
  const addBytes = addQueue.reduce((sum, item) => sum + item.file.size, 0);
  const addProgress =
    addBytes > 0
      ? Math.round(
          (addQueue.reduce(
            (sum, item) =>
              sum + (item.status === "success" ? item.file.size : item.file.size * Math.min(1, Math.max(0, item.progress))),
            0,
          ) /
            addBytes) *
            100,
        )
      : 0;

  const remainingFiles = Math.max(0, session.maxFiles - session.fileCount);
  const remainingBytes = Math.max(0, session.maxTotalSizeBytes - session.totalBytes);

  function toggleSelected(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  }

  function toggleAll() {
    setSelected(selectedAll ? [] : session.files.map((file) => file.id));
  }

  async function deleteFiles(ids: string[]) {
    if (ids.length === 0) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/manage/${token}/files`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds: ids }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; session?: ManagedSession; results?: Array<{ status: string; name: string; error?: string }> }
        | null;
      if (!response.ok || !body?.session) {
        setDeleteError(body?.error?.message ?? "The files could not be deleted.");
        return;
      }
      setSession(body.session);
      setSelected((current) => current.filter((id) => !ids.includes(id)));
      const failed = body.results?.filter((result) => result.status === "failed") ?? [];
      if (failed.length > 0) {
        toast({
          title: `${failed.length} deletion${failed.length === 1 ? "" : "s"} pending`,
          description: "Storage did not confirm removal. An administrator can retry the deletion.",
          variant: "error",
        });
      } else {
        toast({
          title: `${ids.length} ${ids.length === 1 ? "file" : "files"} deleted`,
          description: "The public link now reflects the change.",
          variant: "success",
        });
      }
      router.refresh();
    } catch {
      setDeleteError("Network error. Please try again.");
    } finally {
      setDeleting(false);
      setConfirm(null);
    }
  }

  async function revokePublicLink() {
    setRevoking(true);
    setRevokeError(null);
    try {
      const response = await fetch(`/api/manage/${token}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; revoked?: number; session?: ManagedSession }
        | null;
      if (!response.ok || !body?.session) {
        setRevokeError(body?.error?.message ?? "The public link could not be revoked.");
        return;
      }
      setSession(body.session);
      setSelected([]);
      setRevokeConfirm(false);
      toast({
        title: "Public link revoked",
        description: "Recipients can no longer open or download from the public link. Your files were not deleted.",
        variant: "success",
      });
      router.refresh();
    } catch {
      setRevokeError("Network error. Please try again.");
    } finally {
      setRevoking(false);
    }
  }

  function addFiles(incoming: FileList | File[]) {
    if (!session.canAddFiles || addBusy) return;
    const files = Array.from(incoming);
    const accepted: AddItem[] = [];
    const rejected: string[] = [];
    let count = addQueueRef.current.length;
    let bytes = addQueueRef.current.reduce((sum, item) => sum + item.file.size, 0);

    for (const file of files) {
      if (count >= remainingFiles) {
        rejected.push(`${file.name}: this upload allows ${remainingFiles} more file${remainingFiles === 1 ? "" : "s"}.`);
        continue;
      }
      if (file.size === 0) {
        rejected.push(`${file.name}: empty files are not accepted.`);
        continue;
      }
      if (file.size > session.maxFileSizeBytes) {
        rejected.push(`${file.name}: exceeds the ${formatBytes(session.maxFileSizeBytes)} per-file limit.`);
        continue;
      }
      const extension = extensionOf(file.name);
      if (extension && blockedExtensions.includes(extension)) {
        rejected.push(`${file.name}: .${extension} files are not allowed.`);
        continue;
      }
      if (bytes + file.size > remainingBytes) {
        rejected.push(`${file.name}: this upload has ${formatBytes(remainingBytes)} remaining.`);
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
      setAddQueue((current) => [...current, ...accepted]);
      setAddError(null);
    }
    if (rejected.length > 0) {
      toast({
        title: rejected.length === 1 ? "A file was not added" : `${rejected.length} files were not added`,
        description: rejected.slice(0, 3).join(" "),
        variant: "error",
      });
    }
  }

  function patchAddItem(key: string, patch: Partial<AddItem>) {
    setAddQueue((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function removeAddItem(key: string) {
    if (addPhase === "uploading") return;
    addResultsRef.current.delete(key);
    setAddQueue((current) => current.filter((item) => item.key !== key));
  }

  async function uploadOne(item: AddItem): Promise<void> {
    if (!item.target) throw new Error("No upload target was provided.");
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrsRef.current.set(item.key, xhr);
      xhr.open("POST", item.target!.url, true);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) patchAddItem(item.key, { progress: event.loaded / event.total });
      };
      xhr.onload = () => {
        xhrsRef.current.delete(item.key);
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`Storage rejected the upload (HTTP ${xhr.status}).`));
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

  async function runAddUploads(items: AddItem[]) {
    let cursor = 0;
    const worker = async () => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= items.length) return;
        const item = items[index];
        if (!item.target || !item.serverId) {
          addResultsRef.current.set(item.key, { success: false });
          patchAddItem(item.key, { status: "error", error: "This file has no upload target." });
          continue;
        }
        patchAddItem(item.key, { status: "uploading", progress: 0, error: undefined });
        try {
          await uploadOne(item);
          addResultsRef.current.set(item.key, { success: true, serverId: item.serverId });
          patchAddItem(item.key, { status: "success", progress: 1 });
        } catch (uploadError) {
          if (uploadError instanceof DOMException && uploadError.name === "AbortError") return;
          addResultsRef.current.set(item.key, { success: false });
          patchAddItem(item.key, {
            status: "error",
            error: uploadError instanceof Error ? uploadError.message : "Upload failed.",
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, items.length) }, () => worker()));
  }

  async function finishAdd(successful: AddItem[]) {
    if (successful.length === 0) {
      setAddError("Upload at least one file before adding it to the collection.");
      return;
    }
    setAddPhase("completing");
    setAddError(null);
    try {
      const response = await fetch(`/api/manage/${token}/files/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds: successful.map((item) => item.serverId) }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; added?: number; session?: ManagedSession }
        | null;
      if (!response.ok || !body?.session) {
        setAddError(body?.error?.message ?? "The files could not be added.");
        setAddPhase("partial");
        return;
      }
      setSession(body.session);
      setAddQueue([]);
      addResultsRef.current.clear();
      setAddPhase("idle");
      toast({
        title: `${body.added ?? successful.length} ${(body.added ?? successful.length) === 1 ? "file" : "files"} added`,
        description: "The public collection link is unchanged and now lists the new files.",
        variant: "success",
      });
      router.refresh();
    } catch {
      setAddError("Network error while adding files.");
      setAddPhase("partial");
    }
  }

  async function handleAdd() {
    if (!session.canAddFiles || addQueue.length === 0) return;
    setAddError(null);
    setAddPhase("uploading");
    addResultsRef.current.clear();
    try {
      const response = await fetch(`/api/manage/${token}/files/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: addQueue.map((item) => ({
            name: item.file.name,
            size: item.file.size,
            type: item.file.type || "application/octet-stream",
          })),
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; files?: UploadItem[] }
        | null;
      if (!response.ok || !body?.files) {
        setAddError(body?.error?.message ?? "Additional files could not be prepared.");
        setAddPhase("idle");
        return;
      }
      const prepared = addQueue.map((item, index) => {
        const server = body.files![index];
        return server
          ? { ...item, serverId: server.id, target: server.upload, status: "queued" as const, progress: 0, error: undefined }
          : { ...item, status: "error" as const, error: "The server did not return an upload target." };
      });
      setAddQueue(prepared);
      addQueueRef.current = prepared;
      await runAddUploads(prepared);
      const failed = prepared.filter((item) => !addResultsRef.current.get(item.key)?.success);
      if (failed.length > 0) {
        setAddPhase("partial");
        setAddError(`${failed.length} ${failed.length === 1 ? "file needs" : "files need"} attention.`);
        return;
      }
      await finishAdd(prepared);
    } catch {
      setAddError("Network error while starting the upload.");
      setAddPhase("idle");
    }
  }

  async function retryAddFailed() {
    const failed = addQueueRef.current.filter((item) => item.status === "error" && item.target);
    if (failed.length === 0) return;
    setAddError(null);
    setAddPhase("uploading");
    for (const item of failed) {
      addResultsRef.current.delete(item.key);
      patchAddItem(item.key, { status: "queued", progress: 0, error: undefined });
    }
    await runAddUploads(failed.map((item) => ({ ...item, status: "queued" as const, progress: 0, error: undefined })));
    const remaining = addQueueRef.current.filter((item) => !addResultsRef.current.get(item.key)?.success);
    if (remaining.length > 0) {
      setAddPhase("partial");
      setAddError(`${remaining.length} ${remaining.length === 1 ? "file still needs" : "files still need"} attention.`);
      return;
    }
    await finishAdd(addQueueRef.current);
  }

  async function cancelAdd() {
    xhrsRef.current.forEach((xhr) => xhr.abort());
    xhrsRef.current.clear();
    const ids = addQueueRef.current.map((item) => item.serverId).filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      try {
        const response = await fetch(`/api/manage/${token}/files/abort`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileIds: ids }),
        });
        const body = (await response.json().catch(() => null)) as { session?: ManagedSession } | null;
        if (body?.session) setSession(body.session);
      } catch {
        // Pending upload rows are cleaned up by the expiration process.
      }
    }
    addResultsRef.current.clear();
    setAddQueue([]);
    setAddPhase("idle");
    setAddError(null);
    toast({ title: "Add-files cancelled", variant: "info" });
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge badge-warning">
              <KeyRound className="size-3" />
              Private management
            </span>
            <span className="badge badge-muted">Upload {session.status}</span>
            {session.publicLinkStatus === "active" ? <span className="badge badge-success">Public link active</span> : null}
            {session.publicLinkStatus === "revoked" ? <span className="badge badge-danger">Public link revoked</span> : null}
            {session.publicLinkStatus === "expired" ? <span className="badge badge-warning">Public link expired</span> : null}
            {session.publicLinkStatus === "none" ? <span className="badge badge-muted">No public link</span> : null}
            {session.collection ? <span className="badge badge-muted">Collection</span> : <span className="badge badge-muted">Single file</span>}
          </div>
          <h1 className="mt-3 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
            {session.collection?.name ?? session.files[0]?.name ?? "Upload management"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Uploaded {formatDate(session.createdAt)} · Management access until {formatDate(session.managementExpiresAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {activePublicLinks[0] ? (
            <Link href={activePublicLinks[0].url} target="_blank" className="btn btn-secondary">
              <ExternalLink className="size-4" />
              View public page
            </Link>
          ) : null}
        </div>
      </div>

      <div className="flex items-start gap-3 border-l-2 border-warning bg-warning/5 px-4 py-3 text-sm text-muted-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
        <p>
          This private link lets you manage your uploaded files. You can delete files or add more files to the collection, but
          you cannot change the original upload settings. Do not share this link with recipients.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
        <div className="space-y-8">
          <section className="border">
            <div className="flex items-center justify-between gap-3 border-b bg-muted/30 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">Files</h2>
                <p className="text-xs text-muted-foreground">
                  {session.files.length} {session.files.length === 1 ? "file" : "files"} · {formatBytes(session.totalBytes)}
                </p>
              </div>
              {session.files.length > 0 ? (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={selectedAll} onChange={toggleAll} className="size-4 rounded border-input accent-primary" />
                  Select all
                </label>
              ) : null}
            </div>

            {deleteError ? (
              <div role="alert" className="m-4 flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {deleteError}
              </div>
            ) : null}

            {session.files.length === 0 ? (
              <div className="p-8 text-center">
                <FolderOpen className="mx-auto size-8 text-muted-foreground" />
                <h3 className="mt-3 font-medium">This collection is empty</h3>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                  All files were deleted. You can add files again if the public link is still active and the management link
                  has not expired.
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {session.files.map((file) => (
                  <li key={file.id} className="flex items-center gap-3 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(file.id)}
                      onChange={() => toggleSelected(file.id)}
                      className="size-4 shrink-0 rounded border-input accent-primary"
                      aria-label={`Select ${file.name}`}
                    />
                    <span className="grid size-9 shrink-0 place-items-center rounded-[3px] bg-muted text-muted-foreground">
                      <FileIcon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{file.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatBytes(file.size)} · {file.mimeType} · {file.downloadCount} download
                        {file.downloadCount === 1 ? "" : "s"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">Expires {formatDate(file.expiresAt)}</p>
                    </div>
                    <span className={cn("badge shrink-0", statusStyles[file.status] ?? "badge-muted")}>{file.status.replace(/_/g, " ")}</span>
                    <button
                      type="button"
                      onClick={() => setConfirm({ ids: [file.id], label: file.name })}
                      disabled={deleting || addBusy}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                      aria-label={`Delete ${file.name}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-4 py-3">
              <button
                type="button"
                onClick={() => setConfirm({ ids: selected, label: `${selected.length} selected ${selected.length === 1 ? "file" : "files"}` })}
                disabled={selected.length === 0 || deleting || addBusy}
                className="btn btn-danger btn-sm"
              >
                <Trash2 className="size-3.5" />
                Delete selected {selected.length > 0 ? `(${selected.length})` : ""}
              </button>
              <span className="text-xs text-muted-foreground">Deleted files disappear from the public page immediately.</span>
            </div>
          </section>

          <section className="border">
            <div className="border-b bg-muted/30 px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Plus className="size-4 text-primary" />
                Add files to this collection
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                New files inherit the original expiration and download rules. The public link stays the same.
              </p>
            </div>
            <div className="p-4">
              {!session.canAddFiles ? (
                <div className="rounded-[3px] border border-dashed p-5 text-center">
                  <Lock className="mx-auto size-5 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">Adding files is not available</p>
                  <p className="mt-1 text-xs text-muted-foreground">{session.addFilesBlockedReason ?? "This upload cannot receive more files."}</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {addError ? (
                    <div role="alert" className="flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                      <AlertCircle className="mt-0.5 size-4 shrink-0" />
                      {addError}
                    </div>
                  ) : null}

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => !addBusy && addInputRef.current?.click()}
                    onKeyDown={(event) => {
                      if ((event.key === "Enter" || event.key === " ") && !addBusy) addInputRef.current?.click();
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!addBusy) setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setDragging(false);
                      if (!addBusy && event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
                    }}
                    className={cn(
                      "grid cursor-pointer place-items-center rounded-[3px] border border-dashed p-6 text-center transition-colors",
                      dragging ? "border-primary bg-primary/5" : "hover:border-primary/50 hover:bg-muted/30",
                      addBusy && "cursor-not-allowed opacity-70",
                    )}
                    aria-disabled={addBusy}
                  >
                    <input
                      ref={addInputRef}
                      type="file"
                      multiple
                      className="sr-only"
                      onChange={(event) => {
                        if (event.target.files) addFiles(event.target.files);
                        event.target.value = "";
                      }}
                    />
                    <UploadCloud className="size-6 text-primary" />
                    <p className="mt-2 text-sm font-medium">Drop files here, or browse</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {remainingFiles} more file{remainingFiles === 1 ? "" : "s"} allowed · {formatBytes(remainingBytes)} remaining
                    </p>
                  </div>

                  {addQueue.length > 0 ? (
                    <div className="overflow-hidden rounded-[3px] border">
                      <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                        <span>
                          {addQueue.length} {addQueue.length === 1 ? "file" : "files"} · {formatBytes(addBytes)}
                        </span>
                        <span className="mono">{addProgress}%</span>
                      </div>
                      <div className="h-1.5 bg-muted">
                        <div className="h-full bg-primary transition-[width]" style={{ width: `${addProgress}%` }} />
                      </div>
                      <ul className="divide-y">
                        {addQueue.map((item) => (
                          <li key={item.key} className="flex items-center gap-3 px-3 py-2">
                            <FileIcon className="size-4 shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm">{item.file.name}</p>
                              <p className="text-[11px] text-muted-foreground">{formatBytes(item.file.size)}</p>
                              {item.error ? <p className="text-[11px] text-destructive">{item.error}</p> : null}
                            </div>
                            {item.status === "success" ? <CheckCircle2 className="size-4 text-success" /> : null}
                            {item.status === "uploading" ? <Loader2 className="size-4 animate-spin text-primary" /> : null}
                            {item.status === "error" ? <AlertCircle className="size-4 text-destructive" /> : null}
                            {item.status !== "uploading" && addPhase !== "uploading" ? (
                              <button
                                type="button"
                                onClick={() => removeAddItem(item.key)}
                                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                aria-label={`Remove ${item.file.name}`}
                              >
                                <X className="size-3.5" />
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {addPhase === "idle" ? (
                      <button type="button" onClick={() => void handleAdd()} disabled={addQueue.length === 0 || addBusy} className="btn btn-primary btn-sm">
                        <Plus className="size-3.5" />
                        Add {addQueue.length > 0 ? pluralize(addQueue.length, "file") : "files"}
                      </button>
                    ) : null}
                    {addPhase === "uploading" || addPhase === "completing" ? (
                      <button type="button" onClick={() => void cancelAdd()} className="btn btn-secondary btn-sm">
                        <X className="size-3.5" />
                        Cancel
                      </button>
                    ) : null}
                    {addPhase === "partial" ? (
                      <>
                        <button type="button" onClick={() => void retryAddFailed()} className="btn btn-secondary btn-sm">
                          <RotateCcw className="size-3.5" />
                          Retry failed
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const successful = addQueueRef.current.filter((item) => addResultsRef.current.get(item.key)?.success);
                            void finishAdd(successful);
                          }}
                          disabled={!addQueue.some((item) => item.status === "success")}
                          className="btn btn-primary btn-sm"
                        >
                          <CheckCircle2 className="size-3.5" />
                          Add successful files
                        </button>
                      </>
                    ) : null}
                    {addPhase === "uploading" ? (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Loader2 className="size-3.5 animate-spin" />
                        Uploading and verifying…
                      </span>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section className="border p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Link2 className="size-4 text-primary" />
              Public download link
            </h2>
            {publicLinks.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">No public link is associated with this upload.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {publicLinks.map((link) => {
                  const active = link.status === "active";
                  return (
                    <div key={link.id} className="rounded-[3px] border bg-muted/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="badge badge-muted">{link.kind === "collection" ? "Collection" : "File"}</span>
                        <span className={cn("badge", active ? "badge-success" : link.status === "revoked" ? "badge-danger" : "badge-warning")}>
                          {link.status}
                        </span>
                      </div>
                      {active ? (
                        <>
                          <input readOnly value={link.url} className="input mono mt-2 text-[11px]" onFocus={(event) => event.currentTarget.select()} />
                          <div className="mt-2 flex gap-2">
                            <CopyButton value={link.url} label="Copy" size="sm" />
                            <Link href={link.url} target="_blank" className="btn btn-secondary btn-sm">
                              <ArrowUpRight className="size-3.5" />
                              Open
                            </Link>
                          </div>
                        </>
                      ) : (
                        <p className="mt-2 text-xs text-muted-foreground">
                          This link is {link.status} and cannot be opened or copied. Files were not deleted.
                        </p>
                      )}
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Expires {formatDate(link.expiresAt)} ·{" "}
                        {link.downloadLimit === null ? "Unlimited downloads" : `${link.downloadCount} of ${link.downloadLimit} used`}
                      </p>
                    </div>
                  );
                })}
                {session.publicLinkStatus === "active" ? (
                  <button type="button" onClick={() => setRevokeConfirm(true)} className="btn btn-danger btn-sm w-full">
                    <Link2Off className="size-3.5" />
                    Revoke public link
                  </button>
                ) : null}
                {session.publicLinkStatus === "revoked" ? (
                  <p className="rounded-[3px] border border-destructive/20 bg-destructive/5 p-2 text-[11px] leading-relaxed text-destructive">
                    Public sharing is revoked. Recipients cannot open this link or download files. Files remain in storage
                    until you delete them or the upload expires.
                  </p>
                ) : null}
                {revokeError ? (
                  <p role="alert" className="rounded-[3px] border border-destructive/30 bg-destructive/5 p-2 text-[11px] text-destructive">
                    {revokeError}
                  </p>
                ) : null}
                <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" />
                  Adding files does not change this link or its original settings.
                </p>
              </div>
            )}
          </section>

          <section className="border p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Lock className="size-4 text-muted-foreground" />
              Original settings
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Sharing mode</dt>
                <dd className="font-medium capitalize">{session.mode}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Public expiry</dt>
                <dd className="text-right font-medium">{formatDate(session.expiresAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Download limit</dt>
                <dd className="font-medium">{session.downloadLimit === null ? "Unlimited" : session.downloadLimit}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Password</dt>
                <dd className="font-medium">{session.passwordProtected ? "Protected" : "None"}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Management expiry</dt>
                <dd className="text-right font-medium">{formatDate(session.managementExpiresAt)}</dd>
              </div>
            </dl>
            <div className="mt-3 rounded-[3px] border bg-muted/30 p-3 text-[11px] leading-relaxed text-muted-foreground">
              These settings were fixed when the upload completed. This page cannot change expiration, download limits,
              password protection, or sharing mode.
            </div>
          </section>

          <section className="border p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Download className="size-4 text-muted-foreground" />
              Usage
            </h2>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Files</span>
                <span className="mono">
                  {session.fileCount} / {session.maxFiles}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Size</span>
                <span className="mono">
                  {formatBytes(session.totalBytes)} / {formatBytes(session.maxTotalSizeBytes)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Plan</span>
                <span>{session.plan?.name ?? "Default"}</span>
              </div>
            </div>
          </section>

          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <Clock3 className="mt-0.5 size-3.5 shrink-0" />
            Public access and this management link end together at the original upload expiry. Adding files never extends
            either one.
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete selected files?"
        description={
          confirm
            ? `${confirm.label} will be removed from storage and the public link. This cannot be undone.`
            : undefined
        }
        confirmLabel="Delete files"
        danger
        pending={deleting}
        onConfirm={() => (confirm ? deleteFiles(confirm.ids) : undefined)}
      />

      <ConfirmDialog
        open={revokeConfirm}
        onOpenChange={(open) => !open && setRevokeConfirm(false)}
        title="Revoke the public link?"
        description="Recipients will immediately lose access to the public page and downloads. The files stay in storage and you can still manage or delete them until the upload expires. This cannot be undone from this page."
        confirmLabel="Revoke public link"
        danger
        pending={revoking}
        onConfirm={() => void revokePublicLink()}
      />
    </div>
  );
}

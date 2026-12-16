"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, RotateCcw, Trash2 } from "lucide-react";
import { ClearRecordsButton } from "@/components/admin/clear-records-button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusBadge } from "@/components/admin/ui";
import { useToast } from "@/components/ui/toast";
import { formatBytes, formatDate } from "@/lib/utils";
import type { AdminFile } from "@/lib/services/admin-files";
import type { ClearFilters } from "@/lib/services/records";

export function AdminFilesTable({
  files,
  canDelete,
  canRetry,
  canClear = false,
  clearFilters = {},
  clearFilteredCount = 0,
  clearAllCount = 0,
}: {
  files: AdminFile[];
  canDelete: boolean;
  canRetry: boolean;
  canClear?: boolean;
  clearFilters?: ClearFilters;
  clearFilteredCount?: number;
  clearAllCount?: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ ids: string[]; label: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allSelected = files.length > 0 && selected.length === files.length;

  async function deleteFiles(ids: string[]) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds: ids }),
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; results?: Array<{ status: string; error?: string }> }
        | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "Files could not be deleted.");
        return;
      }
      const failed = body?.results?.filter((result) => result.status === "failed") ?? [];
      setSelected([]);
      if (failed.length > 0) {
        toast({
          title: `${failed.length} deletion${failed.length === 1 ? "" : "s"} pending`,
          description: "Storage did not confirm removal. Retry from this table or the cleanup page.",
          variant: "error",
        });
      } else {
        toast({ title: `${ids.length} ${ids.length === 1 ? "file" : "files"} deleted`, variant: "success" });
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
      setConfirm(null);
    }
  }

  async function retry(fileId: string) {
    setPending(true);
    try {
      const response = await fetch(`/api/admin/files/${fileId}/retry`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string }; status?: string } | null;
      if (!response.ok) {
        toast({ title: "Retry failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Deletion retried", description: body?.status ? `Status: ${body.status}` : undefined, variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      {error ? (
        <div role="alert" className="m-4 flex items-start gap-2 rounded-[3px] border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      ) : null}

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1200px] table-fixed text-left text-sm">
          <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
            <tr>
              <th className="w-[4%] px-3 py-2">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? [] : files.map((file) => file.id))}
                  className="size-4 rounded border-input accent-primary"
                  aria-label="Select all files"
                />
              </th>
              <th className="w-[24%] px-3 py-2 font-medium">File</th>
              <th className="w-[7%] px-3 py-2 font-medium">Size</th>
              <th className="w-[12%] px-3 py-2 font-medium">Uploaded</th>
              <th className="w-[12%] px-3 py-2 font-medium">Expires</th>
              <th className="w-[8%] px-3 py-2 font-medium">Downloads</th>
              <th className="w-[11%] px-3 py-2 font-medium">Status</th>
              <th className="w-[12%] px-3 py-2 font-medium">Collection</th>
              <th className="w-[10%] px-3 py-2 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {files.map((file) => (
              <tr key={file.id} className="hover:bg-muted/20">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={selected.includes(file.id)}
                    onChange={() =>
                      setSelected((current) => (current.includes(file.id) ? current.filter((id) => id !== file.id) : [...current, file.id]))
                    }
                    className="size-4 rounded border-input accent-primary"
                    aria-label={`Select ${file.name}`}
                  />
                </td>
                <td className="px-3 py-2">
                  <div className="min-w-0">
                    <Link href={`/admin/files/${file.id}`} title={file.name} className="block truncate font-medium hover:text-primary">
                      {file.name}
                    </Link>
                    <p className="truncate text-[11px] text-muted-foreground">{file.mimeType}</p>
                  </div>
                </td>
                <td className="px-3 py-2 text-xs"><div className="truncate whitespace-nowrap">{formatBytes(file.sizeBytes)}</div></td>
                <td className="px-3 py-2 text-xs"><div className="truncate whitespace-nowrap">{formatDate(file.createdAt)}</div></td>
                <td className="px-3 py-2 text-xs"><div className="truncate whitespace-nowrap">{formatDate(file.expiresAt)}</div></td>
                <td className="px-3 py-2 text-xs"><div className="truncate whitespace-nowrap">{file.downloadCount}</div></td>
                <td className="px-3 py-2">
                  <div className="truncate"><StatusBadge status={file.displayStatus} /></div>
                </td>
                <td className="px-3 py-2">
                  {file.collectionId ? (
                    <Link href={`/admin/collections/${file.collectionId}`} title={file.collectionName ?? "Collection"} className="block truncate text-xs hover:text-primary">
                      {file.collectionName ?? "Collection"}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Link href={`/admin/files/${file.id}`} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`View ${file.name}`}>
                      <ExternalLink className="size-3.5" />
                    </Link>
                    {canRetry && (file.displayStatus === "deletion_failed" || file.deletionJobStatus === "failed") ? (
                      <button
                        type="button"
                        onClick={() => void retry(file.id)}
                        disabled={pending}
                        className="rounded-md p-1.5 text-warning hover:bg-warning/10"
                        aria-label={`Retry deletion for ${file.name}`}
                      >
                        <RotateCcw className="size-3.5" />
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirm({ ids: [file.id], label: file.name })}
                        disabled={pending || file.status === "deleted"}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                        aria-label={`Delete ${file.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y md:hidden">
        {files.map((file) => (
          <li key={file.id} className="space-y-2 p-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={selected.includes(file.id)}
                onChange={() =>
                  setSelected((current) => (current.includes(file.id) ? current.filter((id) => id !== file.id) : [...current, file.id]))
                }
                className="mt-1 size-4 rounded border-input accent-primary"
                aria-label={`Select ${file.name}`}
              />
              <div className="min-w-0 flex-1">
                <Link href={`/admin/files/${file.id}`} className="block truncate text-sm font-medium">
                  {file.name}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.sizeBytes)} · {file.downloadCount} downloads
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {formatDate(file.createdAt)} · expires {formatDate(file.expiresAt)}
                </p>
              </div>
              <StatusBadge status={file.displayStatus} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={`/admin/files/${file.id}`} className="btn btn-secondary btn-sm">
                View
              </Link>
              {canDelete ? (
                <button type="button" onClick={() => setConfirm({ ids: [file.id], label: file.name })} className="btn btn-danger btn-sm">
                  <Trash2 className="size-3.5" />
                  Delete
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-4 py-3">
        <button
          type="button"
          onClick={() => setConfirm({ ids: selected, label: `${selected.length} selected ${selected.length === 1 ? "file" : "files"}` })}
          disabled={!canDelete || selected.length === 0 || pending}
          className="btn btn-danger btn-sm"
        >
          <Trash2 className="size-3.5" />
          Delete selected {selected.length > 0 ? `(${selected.length})` : ""}
        </button>
        <ClearRecordsButton
          endpoint="/api/admin/files/clear"
          recordLabel="file records"
          description="Only file records whose storage objects are confirmed deleted are eligible. Active or expired files whose objects still exist, files with unresolved deletion jobs, and files with live links remain. Clearing metadata never deletes a storage object."
          filters={clearFilters}
          selectedIds={selected}
          counts={{ selected: selected.length, filtered: clearFilteredCount, all: clearAllCount }}
          canClear={canClear}
          onCleared={() => setSelected([])}
        />
        <span className="text-xs text-muted-foreground">Admin deletion does not require the guest management link.</span>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Delete files?"
        description={confirm ? `${confirm.label} will be removed from storage and public links. This cannot be undone.` : undefined}
        confirmLabel="Delete"
        danger
        pending={pending}
        onConfirm={() => (confirm ? deleteFiles(confirm.ids) : undefined)}
      />
    </div>
  );
}

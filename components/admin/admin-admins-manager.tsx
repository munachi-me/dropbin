"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, History, Pencil, Plus, ShieldCheck, Trash2, UserCheck, UserX, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusBadge } from "@/components/admin/ui";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import type { AdminUser } from "@/lib/types";

interface Role {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  permissions: string[];
}

export function AdminAdminsManager({
  admins,
  roles,
  currentAdmin,
  canManage,
}: {
  admins: AdminUser[];
  roles: Role[];
  currentAdmin: AdminUser;
  canManage: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [editor, setEditor] = useState<{ mode: "create" } | { mode: "edit"; admin: AdminUser } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AdminUser | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function setStatus(admin: AdminUser, status: "active" | "suspended") {
    setPendingId(admin.id);
    try {
      const response = await fetch(`/api/admin/admins/${admin.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Update failed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: status === "active" ? "Administrator reactivated" : "Administrator suspended", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPendingId(null);
    }
  }

  async function remove(admin: AdminUser) {
    setPendingId(admin.id);
    try {
      const response = await fetch(`/api/admin/admins/${admin.id}`, { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        toast({ title: "Administrator not removed", description: body?.error?.message, variant: "error" });
        return;
      }
      toast({ title: "Administrator removed", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Network error", variant: "error" });
    } finally {
      setPendingId(null);
      setConfirmDelete(null);
    }
  }

  return (
    <div className="space-y-5">
      {canManage ? (
        <div className="flex justify-end">
          <button type="button" onClick={() => setEditor({ mode: "create" })} className="btn btn-primary btn-sm">
            <Plus className="size-3.5" />
            New administrator
          </button>
        </div>
      ) : null}

      <section className="card overflow-hidden">
        <div className="border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Administrators</h2>
          <p className="text-xs text-muted-foreground">{admins.length} accounts</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Administrator</th>
                <th className="px-4 py-2 font-medium">Role</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Last login</th>
                <th className="px-4 py-2 font-medium">Created</th>
                <th className="px-4 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {admins.map((admin) => (
                <tr key={admin.id} className="hover:bg-muted/20">
                  <td className="px-4 py-3">
                    <p className="font-medium">
                      {admin.displayName ?? admin.username}
                      {admin.id === currentAdmin.id ? <span className="ml-2 text-[11px] text-muted-foreground">(you)</span> : null}
                    </p>
                    <p className="mono text-[11px] text-muted-foreground">@{admin.username}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {admin.role.name}
                    {admin.isBootstrap ? <span className="ml-1 badge badge-primary">bootstrap</span> : null}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={admin.status} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">{admin.lastLoginAt ? formatDate(admin.lastLoginAt) : "Never"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(admin.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Link href={`/admin/audit?adminId=${admin.id}`} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Activity for ${admin.username}`}>
                        <History className="size-3.5" />
                      </Link>
                      {canManage ? (
                        <>
                          <button type="button" onClick={() => setEditor({ mode: "edit", admin })} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Edit ${admin.username}`}>
                            <Pencil className="size-3.5" />
                          </button>
                          {admin.status === "active" ? (
                            <button
                              type="button"
                              onClick={() => void setStatus(admin, "suspended")}
                              disabled={pendingId === admin.id || admin.id === currentAdmin.id}
                              className="rounded-md p-1.5 text-warning hover:bg-warning/10 disabled:opacity-40"
                              aria-label={`Suspend ${admin.username}`}
                            >
                              <UserX className="size-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void setStatus(admin, "active")}
                              disabled={pendingId === admin.id}
                              className="rounded-md p-1.5 text-success hover:bg-success/10 disabled:opacity-40"
                              aria-label={`Reactivate ${admin.username}`}
                            >
                              <UserCheck className="size-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(admin)}
                            disabled={pendingId === admin.id || admin.id === currentAdmin.id}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                            aria-label={`Remove ${admin.username}`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="size-4 text-primary" />
          Roles and permissions
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">Permissions are assigned through roles and enforced on every admin API route.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {roles.map((role) => (
            <div key={role.id} className="rounded-lg border p-3">
              <p className="text-sm font-medium">{role.name}</p>
              {role.description ? <p className="mt-0.5 text-xs text-muted-foreground">{role.description}</p> : null}
              <div className="mt-2 flex flex-wrap gap-1">
                {role.permissions.map((permission) => (
                  <span key={permission} className="badge badge-muted text-[10px]">
                    {permission}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {editor ? (
        <AdminEditor
          key={editor.mode === "edit" ? editor.admin.id : "new"}
          mode={editor.mode}
          admin={editor.mode === "edit" ? editor.admin : null}
          roles={roles}
          currentAdmin={currentAdmin}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            router.refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        title="Remove this administrator?"
        description={confirmDelete ? `@${confirmDelete.username} will lose access immediately. The last active super admin cannot be removed.` : undefined}
        confirmLabel="Remove administrator"
        danger
        pending={Boolean(pendingId)}
        onConfirm={() => (confirmDelete ? remove(confirmDelete) : undefined)}
      />
    </div>
  );
}

function AdminEditor({
  mode,
  admin,
  roles,
  currentAdmin,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  admin: AdminUser | null;
  roles: Role[];
  currentAdmin: AdminUser;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [username, setUsername] = useState(admin?.username ?? "");
  const [displayName, setDisplayName] = useState(admin?.displayName ?? "");
  const [password, setPassword] = useState("");
  const [roleSlug, setRoleSlug] = useState(admin?.role.slug ?? roles[0]?.slug ?? "");
  const [status, setStatus] = useState<"active" | "suspended">(admin?.status ?? "active");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isSelf = admin?.id === currentAdmin.id;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const payload =
      mode === "create"
        ? { username, displayName: displayName || undefined, password, roleSlug }
        : {
            displayName: displayName || undefined,
            roleSlug,
            status,
            password: password || undefined,
          };
    try {
      const response = await fetch(mode === "create" ? "/api/admin/admins" : `/api/admin/admins/${admin!.id}`, {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setError(body?.error?.message ?? "The administrator could not be saved.");
        return;
      }
      toast({ title: mode === "create" ? "Administrator created" : "Administrator updated", variant: "success" });
      onSaved();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border bg-card shadow-xl">
        <div className="sticky top-0 flex items-center justify-between border-b bg-card px-5 py-3">
          <h2 className="font-semibold">{mode === "create" ? "New administrator" : `Edit @${admin?.username}`}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4 p-5">
          {error ? (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {error}
            </div>
          ) : null}
          {mode === "create" ? (
            <div className="space-y-1.5">
              <label htmlFor="admin-username" className="label">Username</label>
              <input id="admin-username" className="input" value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={80} />
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label htmlFor="admin-display" className="label">Display name</label>
            <input id="admin-display" className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="admin-role" className="label">Role</label>
            <select id="admin-role" className="select" value={roleSlug} onChange={(event) => setRoleSlug(event.target.value)}>
              {roles.map((role) => (
                <option key={role.slug} value={role.slug}>{role.name}</option>
              ))}
            </select>
            <p className="hint">Only a super admin can assign the super admin role.</p>
          </div>
          {mode === "edit" ? (
            <div className="space-y-1.5">
              <label htmlFor="admin-status" className="label">Status</label>
              <select id="admin-status" className="select" value={status} onChange={(event) => setStatus(event.target.value as "active" | "suspended")} disabled={isSelf}>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label htmlFor="admin-password" className="label">
              {mode === "create" ? "Password" : "New password (optional)"}
            </label>
            <input
              id="admin-password"
              type="password"
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required={mode === "create"}
              minLength={mode === "create" ? 12 : undefined}
              autoComplete="new-password"
            />
            <p className="hint">At least 12 characters, including a letter and a number.</p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
            <button type="submit" disabled={pending} className="btn btn-primary">
              {pending ? "Saving…" : mode === "create" ? "Create administrator" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

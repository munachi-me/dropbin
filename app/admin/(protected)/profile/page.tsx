import { AdminPasswordForm } from "@/components/admin/admin-password-form";
import { AdminPageHeader } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "My account" };

export default async function AdminProfilePage() {
  const admin = await requirePageAdmin();
  return (
    <div className="space-y-5">
      <AdminPageHeader title="My account" description="Your administrator identity, role, permissions, and password." />
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <section className="border p-5">
          <h2 className="text-sm font-semibold">Identity</h2>
          <dl className="mt-3 space-y-2.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Username</dt>
              <dd className="mono">@{admin.username}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Display name</dt>
              <dd>{admin.displayName ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Role</dt>
              <dd>{admin.role.name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Status</dt>
              <dd className="capitalize">{admin.status}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Bootstrap account</dt>
              <dd>{admin.isBootstrap ? "Yes" : "No"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Last login</dt>
              <dd>{admin.lastLoginAt ? formatDate(admin.lastLoginAt) : "—"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Created</dt>
              <dd>{formatDate(admin.createdAt)}</dd>
            </div>
          </dl>
          <h3 className="mt-5 text-xs font-medium text-muted-foreground">Permissions</h3>
          <div className="mt-2 flex flex-wrap gap-1">
            {admin.permissions.map((permission) => (
              <span key={permission} className="badge badge-muted text-[10px]">{permission}</span>
            ))}
          </div>
        </section>
        <section className="border p-5">
          <h2 className="text-sm font-semibold">Change password</h2>
          <p className="mt-1 text-xs text-muted-foreground">Use a unique password of at least 12 characters.</p>
          <div className="mt-4">
            <AdminPasswordForm />
          </div>
        </section>
      </div>
    </div>
  );
}

import { AdminSettingsForm } from "@/components/admin/admin-settings-form";
import { AdminPageHeader } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getSettings } from "@/lib/services/settings";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform settings" };

export default async function AdminSettingsPage() {
  const admin = await requirePageAdmin("settings.view");
  const settings = await getSettings();
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Platform settings"
        description="Operational settings stored in PostgreSQL. Changes are authorized server-side and recorded in the audit log."
      />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.6fr]">
        <AdminSettingsForm settings={settings} canManage={admin.permissions.includes("settings.manage")} />
        <aside className="space-y-5">
          <section className="border p-5">
            <h2 className="text-sm font-semibold">Last cleanup</h2>
            {settings.lastCleanup ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="capitalize">{settings.lastCleanup.status}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Finished</dt>
                  <dd>{settings.lastCleanup.finishedAt ? formatDate(settings.lastCleanup.finishedAt) : "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Found</dt>
                  <dd>{settings.lastCleanup.filesFound}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Deleted</dt>
                  <dd>{settings.lastCleanup.filesDeleted}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Failed</dt>
                  <dd>{settings.lastCleanup.filesFailed}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">No cleanup run recorded.</p>
            )}
          </section>
          <section className="border p-5 text-xs leading-relaxed text-muted-foreground">
            <h2 className="text-sm font-semibold text-foreground">Management lifetime</h2>
            <p className="mt-2">
              The public download link expiry is set per upload. The management link lifetime is a platform setting applied
              when the upload session is created, capped by the upload&apos;s own expiration. Changing this setting does not
              extend existing management links.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

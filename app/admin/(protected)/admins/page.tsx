import { AdminAdminsManager } from "@/components/admin/admin-admins-manager";
import { AdminPageHeader } from "@/components/admin/ui";
import { listAdmins, listRoles, requirePageAdmin } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administrators" };

export default async function AdminAdminsPage() {
  const admin = await requirePageAdmin("admins.view");
  const [admins, roles] = await Promise.all([listAdmins(), listRoles()]);
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Administrators"
        description="Create and manage platform administrators, assign roles, suspend access, and review activity history."
      />
      <AdminAdminsManager
        admins={admins}
        roles={roles}
        currentAdmin={admin}
        canManage={admin.permissions.includes("admins.manage")}
      />
    </div>
  );
}

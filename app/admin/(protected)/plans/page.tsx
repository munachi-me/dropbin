import { AdminPlansManager } from "@/components/admin/admin-plans-manager";
import { AdminPageHeader } from "@/components/admin/ui";
import { requirePageAdmin } from "@/lib/auth/admin";
import { getGuestPlanStatus, listAllPlans } from "@/lib/services/plans";
import { listPlanUsage } from "@/lib/services/plans-admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plans" };

export default async function AdminPlansPage() {
  const admin = await requirePageAdmin("plans.view");
  const [plans, usage, guestStatus] = await Promise.all([listAllPlans(), listPlanUsage(), getGuestPlanStatus()]);
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Plans"
        description="Database-driven plans and limits. Uploads enforce these values on the server. Checkout is not enabled in this deployment."
      />
      <AdminPlansManager
        plans={plans}
        usage={usage}
        guestStatus={guestStatus}
        canManage={admin.permissions.includes("plans.manage")}
      />
    </div>
  );
}

import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { getDashboardData } from "@/lib/services/dashboard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("dashboard.view");
    return getDashboardData();
  });
}

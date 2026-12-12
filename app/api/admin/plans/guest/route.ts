import { assertSameOrigin, clientIp, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { restoreGuestPlan } from "@/lib/services/bootstrap";
import { getGuestPlanStatus } from "@/lib/services/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("plans.manage");
    await restoreGuestPlan(admin.id, hashIp(clientIp(request)));
    return { status: await getGuestPlanStatus() };
  });
}

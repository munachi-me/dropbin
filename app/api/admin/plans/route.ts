import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { planSchema } from "@/lib/validation";
import { listAllPlans } from "@/lib/services/plans";
import { createPlan, listPlanUsage } from "@/lib/services/plans-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("plans.view");
    return { plans: await listAllPlans(), usage: await listPlanUsage() };
  });
}

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("plans.manage");
    const input = await parseJson(request, planSchema);
    return { plan: await createPlan(input, admin.id, hashIp(clientIp(request))) };
  });
}

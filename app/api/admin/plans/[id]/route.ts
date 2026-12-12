import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { planSchema } from "@/lib/validation";
import { deletePlan, updatePlan } from "@/lib/services/plans-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("plans.manage");
    const { id } = await context.params;
    const input = await parseJson(request, planSchema);
    return { plan: await updatePlan(id, input, admin.id, hashIp(clientIp(request))) };
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("plans.manage");
    const { id } = await context.params;
    await deletePlan(id, admin.id, hashIp(clientIp(request)));
    return { ok: true };
  });
}

import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { deleteAdmin, requireApiAdmin, updateAdmin } from "@/lib/auth/admin";
import { adminUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const actor = await requireApiAdmin("admins.manage");
    const { id } = await context.params;
    const input = await parseJson(request, adminUpdateSchema);
    const admin = await updateAdmin(id, input, actor, hashIp(clientIp(request)));
    return { admin };
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const actor = await requireApiAdmin("admins.manage");
    const { id } = await context.params;
    await deleteAdmin(id, actor, hashIp(clientIp(request)));
    return { ok: true };
  });
}

import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { createAdmin, listAdmins, requireApiAdmin } from "@/lib/auth/admin";
import { adminCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("admins.view");
    return { admins: await listAdmins() };
  });
}

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const actor = await requireApiAdmin("admins.manage");
    const input = await parseJson(request, adminCreateSchema);
    const admin = await createAdmin(input, actor, hashIp(clientIp(request)));
    return { admin };
  });
}

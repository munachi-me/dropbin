import { route } from "@/lib/http";
import { listRoles, requireApiAdmin } from "@/lib/auth/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("admins.view");
    return { roles: await listRoles() };
  });
}

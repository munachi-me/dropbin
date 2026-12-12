import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => ({ admin: await requireApiAdmin() }));
}

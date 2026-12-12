import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { listAudit } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("audit.view");
    const url = new URL(request.url);
    return listAudit({
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
      action: url.searchParams.get("action") ?? undefined,
      search: url.searchParams.get("q") ?? undefined,
      adminId: url.searchParams.get("adminId") ?? undefined,
    });
  });
}

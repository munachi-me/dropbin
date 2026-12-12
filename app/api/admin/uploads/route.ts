import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { listUploads } from "@/lib/services/admin-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("uploads.view");
    const url = new URL(request.url);
    return listUploads({
      search: url.searchParams.get("q") ?? undefined,
      status: url.searchParams.get("status") ?? "all",
      mode: url.searchParams.get("mode") ?? "all",
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    });
  });
}

import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { listCollections } from "@/lib/services/admin-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("collections.view");
    const url = new URL(request.url);
    return listCollections({
      search: url.searchParams.get("q") ?? undefined,
      includeDeleted: url.searchParams.get("includeDeleted") === "1",
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    });
  });
}

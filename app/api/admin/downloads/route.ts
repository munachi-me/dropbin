import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { listDownloads, type DownloadKindFilter } from "@/lib/services/downloads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = new Set(["all", "file", "collection"]);

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("analytics.view");
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") ?? "all";
    return listDownloads({
      search: url.searchParams.get("q") ?? undefined,
      kind: (KINDS.has(kind) ? kind : "all") as DownloadKindFilter,
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    });
  });
}

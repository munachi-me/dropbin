import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { deleteFilesSchema } from "@/lib/validation";
import { adminDeleteFiles, listFiles, type FileKindFilter, type FileStatusFilter } from "@/lib/services/admin-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = new Set(["all", "active", "expired", "deleted", "deletion_failed", "pending", "deleting"]);
const KINDS = new Set(["all", "image", "video", "audio", "pdf", "archive", "document", "other"]);
const SORTS = new Set(["newest", "oldest", "largest", "expiring"]);

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("files.view");
    const url = new URL(request.url);
    const status = url.searchParams.get("status") ?? "all";
    const kind = url.searchParams.get("kind") ?? "all";
    const sort = url.searchParams.get("sort") ?? "newest";
    return listFiles({
      search: url.searchParams.get("q") ?? undefined,
      status: (STATUSES.has(status) ? status : "all") as FileStatusFilter,
      kind: (KINDS.has(kind) ? kind : "all") as FileKindFilter,
      sort: (SORTS.has(sort) ? sort : "newest") as "newest" | "oldest" | "largest" | "expiring",
      sessionId: url.searchParams.get("sessionId") ?? undefined,
      collectionId: url.searchParams.get("collectionId") ?? undefined,
      page: Number(url.searchParams.get("page") ?? 1),
      pageSize: Number(url.searchParams.get("pageSize") ?? 25),
    });
  });
}

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("files.delete");
    const input = await parseJson(request, deleteFilesSchema);
    const results = await adminDeleteFiles(input.fileIds, admin.id, hashIp(clientIp(request)));
    return { results };
  });
}

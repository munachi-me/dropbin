import { assertSameOrigin, clientIp, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { adminDeleteFiles, getFileDetail } from "@/lib/services/admin-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    await requireApiAdmin("files.view");
    const { id } = await context.params;
    return getFileDetail(id);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("files.delete");
    const { id } = await context.params;
    const results = await adminDeleteFiles([id], admin.id, hashIp(clientIp(request)));
    return { results };
  });
}

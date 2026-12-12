import { assertSameOrigin, clientIp, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { adminDeleteUpload, getUploadDetail } from "@/lib/services/admin-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    await requireApiAdmin("uploads.view");
    const { id } = await context.params;
    return getUploadDetail(id);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("files.delete");
    const { id } = await context.params;
    return adminDeleteUpload(id, admin.id, hashIp(clientIp(request)));
  });
}

import { assertSameOrigin, clientIp, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { retryFileDeletion } from "@/lib/services/cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("cleanup.run");
    const { id } = await context.params;
    return retryFileDeletion(id, admin.id, hashIp(clientIp(request)));
  });
}

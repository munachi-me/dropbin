import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { cleanupActionSchema } from "@/lib/validation";
import { getCleanupOverview, retryFailedDeletions, runCleanup } from "@/lib/services/cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("cleanup.view");
    return getCleanupOverview();
  });
}

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("cleanup.run");
    const input = await parseJson(request, cleanupActionSchema);
    const ipHash = hashIp(clientIp(request));
    if (input.action === "retry") {
      return { results: await retryFailedDeletions(admin.id, ipHash) };
    }
    return runCleanup({ triggeredBy: "admin", adminId: admin.id, ipHash });
  });
}

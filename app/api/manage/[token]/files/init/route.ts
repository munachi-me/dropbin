import { assertSameOrigin, clientIp, parseJson, route, userAgent } from "@/lib/http";
import { hashIp, sha256 } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { addFilesSchema } from "@/lib/validation";
import { initAddFiles } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const { token } = await context.params;
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`manage_add:${sha256(token)}:${ipHash ?? "unknown"}`, 40, 60 * 60);
    const input = await parseJson(request, addFilesSchema);
    return initAddFiles(token, input.files, { ipHash, userAgent: userAgent(request) });
  });
}

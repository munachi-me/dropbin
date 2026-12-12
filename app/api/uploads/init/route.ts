import { assertSameOrigin, clientIp, parseJson, route, userAgent } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { initUploadSchema } from "@/lib/validation";
import { initUpload } from "@/lib/services/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`upload_init:${ipHash ?? "unknown"}`, 60, 60 * 60);
    const input = await parseJson(request, initUploadSchema);
    const result = await initUpload(input, { ipHash, userAgent: userAgent(request) });
    return Response.json(result, { status: 201, headers: { "Cache-Control": "no-store" } });
  });
}

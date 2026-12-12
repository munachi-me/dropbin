import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { completeUploadSchema } from "@/lib/validation";
import { completeUpload } from "@/lib/services/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`upload_complete:${ipHash ?? "unknown"}`, 120, 60 * 60);
    const input = await parseJson(request, completeUploadSchema);
    return completeUpload(input);
  });
}

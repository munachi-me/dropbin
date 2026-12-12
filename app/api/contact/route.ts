import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { contactSchema } from "@/lib/validation";
import { createContactMessage } from "@/lib/services/contact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`contact:${ipHash ?? "unknown"}`, 5, 60 * 60);
    const input = await parseJson(request, contactSchema);
    await createContactMessage(input, ipHash);
    return { ok: true };
  });
}

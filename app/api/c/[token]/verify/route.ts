import { clientIp, parseJson, route } from "@/lib/http";
import { hashIp, sha256 } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { passwordSchema } from "@/lib/validation";
import { verifyShareAccess } from "@/lib/services/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    const { token } = await context.params;
    const input = await parseJson(request, passwordSchema);
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`verify:${sha256(token)}:${ipHash ?? "unknown"}`, 30, 60);
    await verifyShareAccess({ token, password: input.password, ipHash });
    return { ok: true };
  });
}

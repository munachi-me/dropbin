import { assertSameOrigin, clientIp, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { revokePublicSharing } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const { token } = await context.params;
    return revokePublicSharing(token, { ipHash: hashIp(clientIp(request)) });
  });
}

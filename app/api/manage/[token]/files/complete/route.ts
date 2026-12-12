import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { addFilesCompleteSchema } from "@/lib/validation";
import { completeAddFiles } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const { token } = await context.params;
    const ipHash = hashIp(clientIp(request));
    const input = await parseJson(request, addFilesCompleteSchema);
    return completeAddFiles(token, input.fileIds, { ipHash });
  });
}

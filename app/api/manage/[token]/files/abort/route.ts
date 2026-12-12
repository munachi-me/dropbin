import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { deleteFilesSchema } from "@/lib/validation";
import { abortAddedFiles } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const { token } = await context.params;
    const input = await parseJson(request, deleteFilesSchema);
    return { session: await abortAddedFiles(token, input.fileIds, { ipHash: hashIp(clientIp(request)) }) };
  });
}

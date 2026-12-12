import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { deleteFilesSchema } from "@/lib/validation";
import { deleteManagedFiles } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ token: string }> }) {
  return route(async () => {
    assertSameOrigin(request);
    const { token } = await context.params;
    const ipHash = hashIp(clientIp(request));
    const input = await parseJson(request, deleteFilesSchema);
    return deleteManagedFiles(token, input.fileIds, { ipHash });
  });
}

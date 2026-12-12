import { assertSameOrigin, parseJson, route } from "@/lib/http";
import { abortUploadSchema } from "@/lib/validation";
import { abortUpload } from "@/lib/services/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const input = await parseJson(request, abortUploadSchema);
    await abortUpload(input);
    return { ok: true };
  });
}

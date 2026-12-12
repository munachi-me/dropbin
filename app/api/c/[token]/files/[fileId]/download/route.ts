import { clientIp, parseFormOrJson, userAgent } from "@/lib/http";
import { hashIp, sha256 } from "@/lib/crypto";
import { enforceRateLimit } from "@/lib/rate-limit";
import { passwordSchema } from "@/lib/validation";
import { authorizeDownload } from "@/lib/services/shares";
import { buildDownloadResponse, downloadErrorResponse } from "@/lib/download-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string; fileId: string }> },
) {
  const { token, fileId } = await context.params;
  try {
    const input = await parseFormOrJson(request, passwordSchema);
    const ipHash = hashIp(clientIp(request));
    await enforceRateLimit(`download:${sha256(token)}:${ipHash ?? "unknown"}`, 120, 60);
    const download = await authorizeDownload({
      token,
      password: input.password,
      fileId,
      ipHash,
      userAgent: userAgent(request),
    });
    return buildDownloadResponse(request, download);
  } catch (error) {
    return downloadErrorResponse(request, error, `/c/${token}`);
  }
}

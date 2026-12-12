import { errorResponse } from "@/lib/http";
import { Errors } from "@/lib/errors";
import { getPublicShareInfo } from "@/lib/services/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const info = await getPublicShareInfo(token);
    if (!info) throw Errors.notFound("This link does not exist.");
    return Response.json(info, {
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

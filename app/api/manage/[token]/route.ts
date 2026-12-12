import { errorResponse } from "@/lib/http";
import { getManagedSession } from "@/lib/services/management";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const session = await getManagedSession(token);
    return Response.json(session, {
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

import { query } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await query("SELECT 1");
    const storage = await getStorage().health();
    return Response.json(
      { status: storage ? "ok" : "degraded", database: "ok", storage: storage ? "ok" : "unavailable" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return errorResponse(new Error("Health check failed"));
  }
}

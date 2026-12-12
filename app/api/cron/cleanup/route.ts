import { safeEqual } from "@/lib/crypto";
import { runCleanup } from "@/lib/services/cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization");
  const provided =
    header?.startsWith("Bearer ") ? header.slice(7) : request.headers.get("x-cleanup-secret") ?? "";
  return Boolean(provided) && safeEqual(provided, secret);
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: { code: "UNAUTHORIZED", message: "Unauthorized" } }, { status: 401 });
  }
  const summary = await runCleanup({ triggeredBy: "cron" });
  return Response.json(summary, { status: summary.status === "failed" ? 500 : 200 });
}

export async function POST(request: Request) {
  return handle(request);
}

export async function GET(request: Request) {
  return handle(request);
}

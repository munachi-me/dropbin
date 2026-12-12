import { listPublicPlans } from "@/lib/services/plans";
import { route } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => ({ plans: await listPublicPlans() }));
}

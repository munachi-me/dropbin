import { route } from "@/lib/http";
import { requireApiAdmin } from "@/lib/auth/admin";
import { listContactMessages } from "@/lib/services/contact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return route(async () => {
    await requireApiAdmin("contact.view");
    const url = new URL(request.url);
    return listContactMessages(
      Number(url.searchParams.get("page") ?? 1),
      Number(url.searchParams.get("pageSize") ?? 25),
    );
  });
}

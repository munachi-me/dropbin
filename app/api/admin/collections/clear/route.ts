import { handleClearRecords } from "@/lib/clear-records-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleClearRecords(request, "collections", ["records.clear", "collections.view"]);
}

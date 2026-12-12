import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { settingsSchema } from "@/lib/validation";
import { getSettings, updateSettings } from "@/lib/services/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return route(async () => {
    await requireApiAdmin("settings.view");
    return { settings: await getSettings() };
  });
}

export async function PUT(request: Request) {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin("settings.manage");
    const input = await parseJson(request, settingsSchema);
    const settings = await updateSettings(input, admin.id, hashIp(clientIp(request)));
    return { settings };
  });
}

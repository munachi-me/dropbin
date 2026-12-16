import { assertSameOrigin, clientIp, parseJson, route } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { requireApiAdmin } from "@/lib/auth/admin";
import { Errors } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { clearRecordsSchema } from "@/lib/validation";
import { clearRecords, type ClearResource } from "@/lib/services/records";

export async function handleClearRecords(
  request: Request,
  resource: ClearResource,
  requiredPermissions: string[],
): Promise<Response> {
  return route(async () => {
    assertSameOrigin(request);
    const admin = await requireApiAdmin(requiredPermissions[0]);
    for (const permission of requiredPermissions.slice(1)) {
      if (!admin.permissions.includes(permission)) throw Errors.forbidden();
    }
    await enforceRateLimit(`admin_clear:${admin.id}`, 30, 60);
    const input = await parseJson(request, clearRecordsSchema);
    return clearRecords(resource, input, admin.id, hashIp(clientIp(request)));
  });
}

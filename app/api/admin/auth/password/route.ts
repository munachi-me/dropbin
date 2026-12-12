import { NextResponse } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, parseJson } from "@/lib/http";
import { hashIp } from "@/lib/crypto";
import { changePasswordSchema } from "@/lib/validation";
import { changeOwnPassword, clearAdminSessionCookie, requireApiAdmin } from "@/lib/auth/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const admin = await requireApiAdmin();
    const input = await parseJson(request, changePasswordSchema);
    await changeOwnPassword(admin.id, input.currentPassword, input.newPassword, hashIp(clientIp(request)));
    const response = NextResponse.json({ ok: true, reauthenticate: true });
    clearAdminSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

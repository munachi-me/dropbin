import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse } from "@/lib/http";
import {
  ADMIN_SESSION_COOKIE,
  clearAdminSessionCookie,
  getSessionIdFromCookieValue,
  logoutAdmin,
} from "@/lib/auth/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const store = await cookies();
    const sessionId = getSessionIdFromCookieValue(store.get(ADMIN_SESSION_COOKIE)?.value);
    await logoutAdmin(sessionId);
    const response = NextResponse.json({ ok: true });
    clearAdminSessionCookie(response);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

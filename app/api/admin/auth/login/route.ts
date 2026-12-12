import { NextResponse } from "next/server";
import { assertSameOrigin, clientIp, errorResponse, parseJson, userAgent } from "@/lib/http";
import { adminLoginSchema } from "@/lib/validation";
import { loginAdmin, setAdminSessionCookie } from "@/lib/auth/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = await parseJson(request, adminLoginSchema);
    const result = await loginAdmin(input.username, input.password, {
      ip: clientIp(request),
      userAgent: userAgent(request),
    });
    const response = NextResponse.json({
      admin: result.admin,
      expiresAt: result.expiresAt.toISOString(),
    });
    setAdminSessionCookie(response, result.sessionId);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}

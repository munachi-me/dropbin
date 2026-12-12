import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { ApiError } from "@/lib/errors";

export function json(data: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details } },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Please check the submitted values.",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400 },
    );
  }
  console.error("[api] unhandled error", error instanceof Error ? error.message : error);
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } },
    { status: 500 },
  );
}

export async function route<T>(handler: () => Promise<T>): Promise<Response> {
  try {
    const result = await handler();
    if (result instanceof Response) return result;
    return json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "BAD_REQUEST", "Request body must be valid JSON");
  }
  return schema.parse(body);
}

export async function parseFormOrJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return parseJson(request, schema);
  const form = await request.formData();
  return schema.parse(Object.fromEntries(form.entries()));
}

export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    if (new URL(origin).host !== host) {
      throw new ApiError(403, "CSRF", "Cross-origin request blocked");
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(403, "CSRF", "Invalid request origin");
  }
}

export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? null;
  return request.headers.get("x-real-ip");
}

export function userAgent(request: Request): string | null {
  return request.headers.get("user-agent");
}

export function isJsonRequest(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("application/json");
}

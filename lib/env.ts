import { z } from "zod";

const serverEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().trim().min(1),
  DATABASE_URL: z.string().trim().min(1),
  DATABASE_URL_POOLED: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).optional(),
  ),
  AWS_ENDPOINT_URL_S3: z.string().trim().min(1),
  AWS_ACCESS_KEY_ID: z.string().trim().min(1),
  AWS_SECRET_ACCESS_KEY: z.string().trim().min(1),
  AWS_REGION: z.string().trim().min(1),
  S3_BUCKET: z.string().trim().min(1),
  CRON_SECRET: z.string().trim().min(32),
  ADMIN_USERNAME: z.string().trim().min(1),
  ADMIN_PASSWORD: z.string().trim().min(8),
  ADMIN_SESSION_SECRET: z.string().trim().min(32),
}).refine((env) => env.CRON_SECRET !== env.ADMIN_SESSION_SECRET, {
  message: "CRON_SECRET and ADMIN_SESSION_SECRET must be different values.",
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const invalid = parsed.error.issues
      .map((issue) => (issue.path.length > 0 ? issue.path.join(".") : issue.message))
      .join(", ");
    throw new Error(`Invalid or missing environment variables: ${invalid}`);
  }
  cached = parsed.data;
  return cached;
}

const LOCAL_APP_URL = "http://localhost:3000";

/**
 * Canonical application origin. Never derive this from Host or forwarded-host
 * headers: those are request-controlled and must not shape share URLs.
 */
export function appUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("NEXT_PUBLIC_APP_URL must be set in production.");
    }
    return LOCAL_APP_URL;
  }

  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be an absolute http(s) URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("NEXT_PUBLIC_APP_URL must use http or https.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== "/") {
    throw new Error("NEXT_PUBLIC_APP_URL must be an origin without credentials, path, query or fragment.");
  }
  return parsed.origin.replace(/\/+$/, "");
}

export function absoluteUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("absoluteUrl only accepts application-relative paths.");
  }
  return new URL(path, `${appUrl()}/`).toString();
}

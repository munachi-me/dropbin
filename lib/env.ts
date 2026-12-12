import { z } from "zod";

const serverEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().trim().min(1),
  DATABASE_URL: z.string().trim().min(1),
  DATABASE_URL_POOLED: z.string().trim().min(1).optional(),
  AWS_ENDPOINT_URL_S3: z.string().trim().min(1),
  AWS_ACCESS_KEY_ID: z.string().trim().min(1),
  AWS_SECRET_ACCESS_KEY: z.string().trim().min(1),
  AWS_REGION: z.string().trim().min(1),
  S3_BUCKET: z.string().trim().min(1),
  CRON_SECRET: z.string().trim().min(32),
  ADMIN_USERNAME: z.string().trim().min(1),
  ADMIN_PASSWORD: z.string().trim().min(8),
  ADMIN_SESSION_SECRET: z.string().trim().min(32),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | null = null;

export function getEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const invalid = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${invalid}`);
  }
  cached = parsed.data;
  return cached;
}

export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

export function absoluteUrl(path: string): string {
  return `${appUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

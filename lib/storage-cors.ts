import { appUrl } from "@/lib/env";
import { getStorage } from "@/lib/storage";

export function configuredCorsOrigins(): string[] {
  const extra = (process.env.S3_CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return [...new Set([appUrl(), ...extra].map((origin) => origin.replace(/\/+$/, "")))];
}

export async function applyStorageCors(): Promise<string[]> {
  const origins = configuredCorsOrigins();
  await getStorage().configureBucketCors(origins);
  return origins;
}

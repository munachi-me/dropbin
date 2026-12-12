import { appUrl } from "@/lib/env";
import { getStorage } from "@/lib/storage";

export const DEVELOPMENT_CORS_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

export const REQUIRED_CORS_METHODS = ["POST"];
export const REQUIRED_CORS_HEADERS = ["content-type"];
export const REQUIRED_CORS_EXPOSE_HEADERS = ["ETag"];
export const CORS_MAX_AGE_SECONDS = 3600;

export interface StorageCorsRule {
  origins: string[];
  methods: string[];
  headers: string[];
  exposeHeaders: string[];
  maxAgeSeconds: number;
}

export interface CorsRuleLike {
  AllowedOrigins?: string[];
  AllowedMethods?: string[];
  AllowedHeaders?: string[];
  ExposeHeaders?: string[];
  MaxAgeSeconds?: number;
}

export interface StorageCorsValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
  origins: string[];
  methods: string[];
  headers: string[];
  exposeHeaders: string[];
  maxAgeSeconds: number;
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

export function expectedStorageCors(): StorageCorsRule {
  const extra = (process.env.S3_CORS_ORIGINS ?? "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);
  const origins = [...DEVELOPMENT_CORS_ORIGINS, appUrl(), ...extra].map(normalizeOrigin);
  return {
    origins: [...new Set(origins)],
    methods: REQUIRED_CORS_METHODS,
    headers: ["*"],
    exposeHeaders: REQUIRED_CORS_EXPOSE_HEADERS,
    maxAgeSeconds: CORS_MAX_AGE_SECONDS,
  };
}

export function configuredCorsOrigins(): string[] {
  return expectedStorageCors().origins;
}

export async function applyStorageCors(): Promise<string[]> {
  const expected = expectedStorageCors();
  await getStorage().configureBucketCors(expected.origins);
  return expected.origins;
}

function includesIgnoreCase(values: string[] | undefined, wanted: string): boolean {
  return (values ?? []).some((value) => value.toLowerCase() === wanted.toLowerCase());
}

export function validateStorageCors(rules: CorsRuleLike[] | undefined): StorageCorsValidation {
  const expected = expectedStorageCors();
  const actualRules = rules ?? [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const allOrigins = [...new Set(actualRules.flatMap((rule) => rule.AllowedOrigins ?? []))];
  const allMethods = [...new Set(actualRules.flatMap((rule) => rule.AllowedMethods ?? []))];
  const allHeaders = [...new Set(actualRules.flatMap((rule) => rule.AllowedHeaders ?? []))];
  const allExposeHeaders = [...new Set(actualRules.flatMap((rule) => rule.ExposeHeaders ?? []))];
  const maxAgeSeconds = Math.max(0, ...actualRules.map((rule) => rule.MaxAgeSeconds ?? 0));

  if (actualRules.length === 0) {
    errors.push("The bucket has no CORS rules.");
  }
  if (allOrigins.includes("*")) {
    errors.push("A wildcard origin is configured. Production must use an explicit origin allowlist.");
  }

  for (const origin of expected.origins) {
    const matching = actualRules.filter((rule) => (rule.AllowedOrigins ?? []).includes(origin));
    if (matching.length === 0) {
      errors.push(`Missing origin: ${origin}`);
      continue;
    }
    if (!matching.some((rule) => includesIgnoreCase(rule.AllowedMethods, "POST"))) {
      errors.push(`Origin ${origin} does not allow POST.`);
    }
    if (
      !matching.some(
        (rule) =>
          (rule.AllowedHeaders ?? []).includes("*") ||
          REQUIRED_CORS_HEADERS.every((header) => includesIgnoreCase(rule.AllowedHeaders, header)),
      )
    ) {
      errors.push(`Origin ${origin} does not allow the required request headers.`);
    }
    if (!matching.some((rule) => includesIgnoreCase(rule.ExposeHeaders, "ETag"))) {
      errors.push(`Origin ${origin} does not expose ETag.`);
    }
  }

  if (maxAgeSeconds > 0 && maxAgeSeconds < 600) {
    warnings.push(`MaxAgeSeconds is ${maxAgeSeconds}; 3600 is recommended to reduce preflights.`);
  }
  if (maxAgeSeconds === 0) {
    warnings.push("MaxAgeSeconds is not set; browsers may preflight every upload.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    origins: allOrigins,
    methods: allMethods,
    headers: allHeaders,
    exposeHeaders: allExposeHeaders,
    maxAgeSeconds,
  };
}

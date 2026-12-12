import { query } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { recordAudit } from "@/lib/services/audit";
import { settingsSchema } from "@/lib/validation";
import type { z } from "zod";

export interface PlatformSettings {
  managementLinkTtlHours: number;
  cleanupBatchSize: number;
  blockedExtensions: string[];
  siteContactEmail: string;
  lastCleanup: {
    runId: string;
    status: string;
    finishedAt: string | null;
    filesFound: number;
    filesDeleted: number;
    filesFailed: number;
  } | null;
}

export const DEFAULT_PLATFORM_SETTINGS: Omit<PlatformSettings, "lastCleanup"> = {
  managementLinkTtlHours: 168,
  cleanupBatchSize: 100,
  blockedExtensions: [
    "exe",
    "bat",
    "cmd",
    "com",
    "scr",
    "msi",
    "dll",
    "ps1",
    "vbs",
    "jse",
    "wsf",
    "wsh",
    "hta",
    "cpl",
    "jar",
  ],
  siteContactEmail: "support@dropbin.app",
};

export const SETTING_KEYS = {
  managementLinkTtlHours: "management_link_ttl_hours",
  cleanupBatchSize: "cleanup_batch_size",
  blockedExtensions: "blocked_extensions",
  siteContactEmail: "site_contact_email",
  lastCleanup: "last_cleanup",
} as const;

export async function getSettings(): Promise<PlatformSettings> {
  const result = await query<{ key: string; value: unknown }>(
    "SELECT key, value FROM platform_settings WHERE key = ANY($1)",
    [Object.values(SETTING_KEYS)],
  );
  const map = new Map(result.rows.map((row) => [row.key, row.value]));
  const last = map.get(SETTING_KEYS.lastCleanup) as PlatformSettings["lastCleanup"] | undefined;
  return {
    managementLinkTtlHours: numberValue(map.get(SETTING_KEYS.managementLinkTtlHours), DEFAULT_PLATFORM_SETTINGS.managementLinkTtlHours),
    cleanupBatchSize: numberValue(map.get(SETTING_KEYS.cleanupBatchSize), DEFAULT_PLATFORM_SETTINGS.cleanupBatchSize),
    blockedExtensions: arrayValue(map.get(SETTING_KEYS.blockedExtensions), DEFAULT_PLATFORM_SETTINGS.blockedExtensions),
    siteContactEmail: stringValue(map.get(SETTING_KEYS.siteContactEmail), DEFAULT_PLATFORM_SETTINGS.siteContactEmail),
    lastCleanup: last ?? null,
  };
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function arrayValue(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : fallback;
}

export async function updateSettings(
  input: z.infer<typeof settingsSchema>,
  adminId: string,
  ipHash: string | null = null,
): Promise<PlatformSettings> {
  const entries: Array<[string, unknown]> = [
    [SETTING_KEYS.managementLinkTtlHours, input.managementLinkTtlHours],
    [SETTING_KEYS.cleanupBatchSize, input.cleanupBatchSize],
    [SETTING_KEYS.blockedExtensions, input.blockedExtensions.map((ext) => ext.toLowerCase().replace(/^\./, ""))],
    [SETTING_KEYS.siteContactEmail, input.siteContactEmail],
  ];
  for (const [key, value] of entries) {
    await query(
      `INSERT INTO platform_settings (key, value, updated_by, updated_at)
       VALUES ($1, $2::jsonb, $3, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [key, JSON.stringify(value), adminId],
    );
  }
  await recordAudit({
    adminId,
    action: "settings.updated",
    targetType: "platform_settings",
    metadata: {
      managementLinkTtlHours: input.managementLinkTtlHours,
      cleanupBatchSize: input.cleanupBatchSize,
      blockedExtensions: input.blockedExtensions,
      siteContactEmail: input.siteContactEmail,
    },
    ipHash,
  });
  return getSettings();
}

export async function recordCleanupRun(summary: {
  runId: string;
  status: string;
  finishedAt: string | null;
  filesFound: number;
  filesDeleted: number;
  filesFailed: number;
}): Promise<void> {
  await query(
    `INSERT INTO platform_settings (key, value, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [SETTING_KEYS.lastCleanup, JSON.stringify(summary)],
  );
}

export function blockedExtensionSet(settings: PlatformSettings): Set<string> {
  return new Set(settings.blockedExtensions.map((extension) => extension.toLowerCase()));
}

export function publicConfig() {
  return {
    appUrl: process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
    storageConfigured: Boolean(getEnv().S3_BUCKET),
  };
}

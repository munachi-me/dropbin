import type { PoolClient } from "pg";
import { hashPassword } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { Errors } from "@/lib/errors";
import { withTransaction } from "@/lib/db";
import { PERMISSIONS, ROLE_DEFINITIONS } from "@/lib/auth/permissions";
import { DEFAULT_PLATFORM_SETTINGS, SETTING_KEYS } from "@/lib/services/settings";
import { mapPlan } from "@/lib/services/plans";
import { recordAudit } from "@/lib/services/audit";

type GlobalWithBootstrap = typeof globalThis & { __dropbinBootstrap?: Promise<void> };

const globalForBootstrap = globalThis as GlobalWithBootstrap;

export const FREE_PLAN = {
  slug: "free",
  name: "Free",
  description: "Share files without an account. Expiring links, password protection and collections.",
  priceCents: 0,
  maxFileSizeBytes: 50 * 1024 * 1024,
  maxUploadSizeBytes: 50 * 1024 * 1024,
  maxFilesPerUpload: 5,
  maxCollectionSizeBytes: 50 * 1024 * 1024,
  allowedExpirationHours: [0.25, 0.5, 1],
  defaultExpirationHours: 1,
  maxExpirationHours: 1,
  allowedFileTypes: [] as string[],
  downloadLimits: [1, 5, 10],
  features: {
    passwordProtection: true,
    collections: true,
    unlimitedDownloads: false,
    customBranding: false,
    prioritySupport: false,
  },
  isActive: true,
  isComingSoon: false,
  isDefault: true,
  displayOrder: 0,
};

const PRO_PLAN = {
  slug: "pro",
  name: "Pro",
  description: "Larger files, longer retention and more downloads for individuals and small teams.",
  priceCents: 900,
  maxFileSizeBytes: 2 * 1024 * 1024 * 1024,
  maxUploadSizeBytes: 10 * 1024 * 1024 * 1024,
  maxFilesPerUpload: 100,
  maxCollectionSizeBytes: 10 * 1024 * 1024 * 1024,
  allowedExpirationHours: [1, 6, 24, 72, 168, 720, 2160],
  defaultExpirationHours: 24,
  maxExpirationHours: 2160,
  allowedFileTypes: [] as string[],
  downloadLimits: [5, 25, 100, 0],
  features: {
    passwordProtection: true,
    collections: true,
    unlimitedDownloads: true,
    customBranding: false,
    prioritySupport: true,
  },
  isActive: true,
  isComingSoon: true,
  isDefault: false,
  displayOrder: 10,
};

const BUSINESS_PLAN = {
  slug: "business",
  name: "Business",
  description: "High-volume sharing with the largest file and collection limits.",
  priceCents: 2900,
  maxFileSizeBytes: 10 * 1024 * 1024 * 1024,
  maxUploadSizeBytes: 50 * 1024 * 1024 * 1024,
  maxFilesPerUpload: 500,
  maxCollectionSizeBytes: 50 * 1024 * 1024 * 1024,
  allowedExpirationHours: [1, 6, 24, 72, 168, 720, 2160, 8760],
  defaultExpirationHours: 24,
  maxExpirationHours: 8760,
  allowedFileTypes: [] as string[],
  downloadLimits: [10, 50, 250, 1000, 0],
  features: {
    passwordProtection: true,
    collections: true,
    unlimitedDownloads: true,
    customBranding: true,
    prioritySupport: true,
  },
  isActive: true,
  isComingSoon: true,
  isDefault: false,
  displayOrder: 20,
};

async function upsertRoleAndPermissions(client: PoolClient): Promise<Map<string, string>> {
  for (const permission of PERMISSIONS) {
    await client.query(
      `INSERT INTO permissions (key, description) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description`,
      [permission.key, permission.description],
    );
  }

  const roleIds = new Map<string, string>();
  for (const [slug, definition] of Object.entries(ROLE_DEFINITIONS)) {
    const result = await client.query<{ id: string }>(
      `INSERT INTO roles (slug, name, description, is_system)
       VALUES ($1, $2, $3, true)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, is_system = true
       RETURNING id`,
      [slug, definition.name, definition.description],
    );
    const roleId = result.rows[0].id;
    roleIds.set(slug, roleId);
    await client.query("DELETE FROM admin_role_permissions WHERE role_id = $1", [roleId]);
    await client.query(
      `INSERT INTO admin_role_permissions (role_id, permission_id)
       SELECT $1, id FROM permissions WHERE key = ANY($2::text[])`,
      [roleId, definition.permissions],
    );
  }
  return roleIds;
}

async function syncEntitlements(
  client: PoolClient,
  planId: string,
  plan: {
    features: Record<string, boolean>;
    maxFileSizeBytes: number;
    maxUploadSizeBytes: number;
    maxFilesPerUpload: number;
    maxCollectionSizeBytes: number;
    defaultExpirationHours: number;
    maxExpirationHours: number;
  },
): Promise<void> {
  const featureEntries = Object.entries(plan.features).map(([key, enabled]) => ({
    key,
    enabled,
    limit: null as number | null,
  }));
  const limitEntries = [
    { key: "max_file_size_bytes", enabled: true, limit: plan.maxFileSizeBytes },
    { key: "max_upload_size_bytes", enabled: true, limit: plan.maxUploadSizeBytes },
    { key: "max_files_per_upload", enabled: true, limit: plan.maxFilesPerUpload },
    { key: "max_collection_size_bytes", enabled: true, limit: plan.maxCollectionSizeBytes },
    { key: "default_expiration_hours", enabled: true, limit: plan.defaultExpirationHours },
    { key: "max_expiration_hours", enabled: true, limit: plan.maxExpirationHours },
  ];
  for (const entry of [...featureEntries, ...limitEntries]) {
    await client.query(
      `INSERT INTO entitlements (plan_id, feature_key, enabled, limit_value)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (plan_id, feature_key)
       DO UPDATE SET enabled = EXCLUDED.enabled, limit_value = EXCLUDED.limit_value`,
      [planId, entry.key, entry.enabled, entry.limit],
    );
  }
}

async function insertPlan(client: PoolClient, plan: typeof FREE_PLAN): Promise<void> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO plans (
       slug, name, description, price_cents, currency, billing_interval,
       max_file_size_bytes, max_upload_size_bytes, max_files_per_upload, max_collection_size_bytes,
       allowed_expiration_hours, default_expiration_hours, max_expiration_hours, allowed_file_types,
       download_limits, features, is_active, is_coming_soon, is_default, display_order
     ) VALUES ($1,$2,$3,$4,'USD','month',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     ON CONFLICT (slug) DO NOTHING
     RETURNING id`,
    [
      plan.slug,
      plan.name,
      plan.description,
      plan.priceCents,
      plan.maxFileSizeBytes,
      plan.maxUploadSizeBytes,
      plan.maxFilesPerUpload,
      plan.maxCollectionSizeBytes,
      plan.allowedExpirationHours,
      plan.defaultExpirationHours,
      plan.maxExpirationHours,
      plan.allowedFileTypes,
      plan.downloadLimits,
      JSON.stringify(plan.features),
      plan.isActive,
      plan.isComingSoon,
      plan.isDefault,
      plan.displayOrder,
    ],
  );
  const id = result.rows[0]?.id;
  if (id) await syncEntitlements(client, id, plan);
}

async function runBootstrap(): Promise<void> {
  const env = getEnv();
  await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(872341)");
    const roleIds = await upsertRoleAndPermissions(client);

    const planCount = await client.query<{ count: string }>("SELECT count(*) FROM plans");
    if (Number(planCount.rows[0].count) === 0) {
      await insertPlan(client, FREE_PLAN);
      await insertPlan(client, PRO_PLAN);
      await insertPlan(client, BUSINESS_PLAN);
    } else {
      const free = await client.query<{ id: string }>("SELECT id FROM plans WHERE slug = 'free'");
      if (!free.rows[0]) {
        const hasDefault = await client.query<{ count: string }>(
          "SELECT count(*) FROM plans WHERE is_default = true",
        );
        await insertPlan(client, {
          ...FREE_PLAN,
          isDefault: Number(hasDefault.rows[0].count) === 0,
        });
      }
    }

    const settings: Array<[string, unknown]> = [
      [SETTING_KEYS.managementLinkTtlHours, DEFAULT_PLATFORM_SETTINGS.managementLinkTtlHours],
      [SETTING_KEYS.cleanupBatchSize, DEFAULT_PLATFORM_SETTINGS.cleanupBatchSize],
      [SETTING_KEYS.blockedExtensions, DEFAULT_PLATFORM_SETTINGS.blockedExtensions],
    ];
    for (const [key, value] of settings) {
      await client.query(
        `INSERT INTO platform_settings (key, value) VALUES ($1, $2::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [key, JSON.stringify(value)],
      );
    }

    const adminCount = await client.query<{ count: string }>("SELECT count(*) FROM admins");
    if (Number(adminCount.rows[0].count) === 0) {
      const superAdminRole = roleIds.get("super_admin");
      if (!superAdminRole) throw new Error("Super admin role was not created");
      const passwordHash = await hashPassword(env.ADMIN_PASSWORD);
      await client.query(
        `INSERT INTO admins (username, display_name, password_hash, role_id, status, is_bootstrap, password_changed_at)
         VALUES ($1, $2, $3, $4, 'active', true, now())`,
        [env.ADMIN_USERNAME.toLowerCase(), "Super Admin", passwordHash, superAdminRole],
      );
    } else if (env.ADMIN_USERNAME) {
      const superAdminRole = roleIds.get("super_admin");
      if (superAdminRole) {
        await client.query(
          `UPDATE admins
           SET role_id = $1, is_bootstrap = true
           WHERE lower(username) = lower($2) AND (role_id <> $1 OR is_bootstrap = false)`,
          [superAdminRole, env.ADMIN_USERNAME],
        );
      }
    }

    await client.query(
      `UPDATE admins
       SET display_name = 'Super Admin'
       WHERE is_bootstrap = true AND display_name = 'Bootstrap Super Admin'`,
    );

    await client.query(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES ('bootstrap_version', $1::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(1)],
    );
  });
}

const GUEST_PLAN_COLUMNS = `id, slug, name, description, price_cents, currency, billing_interval,
  max_file_size_bytes, max_upload_size_bytes, max_files_per_upload, max_collection_size_bytes,
  allowed_expiration_hours, default_expiration_hours, max_expiration_hours, allowed_file_types,
  download_limits, features, is_active, is_coming_soon, is_default, display_order`;

export async function restoreGuestPlan(adminId: string | null, ipHash: string | null) {
  const restored = await withTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(872341)");
    const existing = await client.query<{ id: string }>(
      "SELECT id FROM plans WHERE slug = 'free' FOR UPDATE",
    );
    let planId = existing.rows[0]?.id;

    if (!planId) {
      await client.query("UPDATE plans SET is_default = false WHERE is_default = true");
      await insertPlan(client, FREE_PLAN);
      const inserted = await client.query<{ id: string }>(
        "SELECT id FROM plans WHERE slug = 'free'",
      );
      planId = inserted.rows[0]?.id;
    } else {
      await client.query(
        "UPDATE plans SET is_default = false WHERE is_default = true AND id <> $1",
        [planId],
      );
      await client.query(
        `UPDATE plans
         SET is_active = true, is_coming_soon = false, price_cents = 0, is_default = true
         WHERE id = $1`,
        [planId],
      );
    }

    if (!planId) throw Errors.internal("The Free guest plan could not be restored.");
    const row = await client.query<Parameters<typeof mapPlan>[0]>(
      `SELECT ${GUEST_PLAN_COLUMNS} FROM plans WHERE id = $1`,
      [planId],
    );
    const record = mapPlan(row.rows[0]);
    await syncEntitlements(client, record.id, record);
    return record;
  });

  await recordAudit({
    adminId,
    action: "plan.guest_restored",
    targetType: "plan",
    targetId: restored.id,
    metadata: { slug: restored.slug, name: restored.name },
    ipHash,
  });
  return restored;
}

export async function ensureBootstrap(): Promise<void> {
  if (!globalForBootstrap.__dropbinBootstrap) {
    globalForBootstrap.__dropbinBootstrap = runBootstrap().catch((error) => {
      globalForBootstrap.__dropbinBootstrap = undefined;
      throw error;
    });
  }
  return globalForBootstrap.__dropbinBootstrap;
}

export function resetBootstrapCache(): void {
  globalForBootstrap.__dropbinBootstrap = undefined;
}

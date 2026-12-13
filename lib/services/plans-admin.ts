import type { PoolClient } from "pg";
import { query, withTransaction } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { recordAudit } from "@/lib/services/audit";
import { mapPlan } from "@/lib/services/plans";
import type { PlanRecord } from "@/lib/types";
import type { z } from "zod";
import type { planSchema } from "@/lib/validation";

type PlanInput = z.infer<typeof planSchema>;
type NormalizedPlan = PlanInput & {
  defaultExpirationHours: number;
  maxExpirationHours: number;
  allowedFileTypes: string[];
};

function normalize(input: PlanInput): NormalizedPlan {
  const allowedExpirationHours = [...new Set(input.allowedExpirationHours)].sort((a, b) => a - b);
  const downloadLimits = [...new Set(input.downloadLimits)].sort((a, b) => a - b);
  const defaultExpirationHours = input.defaultExpirationHours ?? (allowedExpirationHours.includes(1) ? 1 : allowedExpirationHours[0]);
  const maxExpirationHours = input.maxExpirationHours ?? Math.max(...allowedExpirationHours);
  const allowedFileTypes = [
    ...new Set(
      (input.allowedFileTypes ?? [])
        .map((value) => value.trim().toLowerCase().replace(/^\./, ""))
        .filter((value) => /^[a-z0-9]+$/.test(value)),
    ),
  ];
  if (input.maxFileSizeBytes > input.maxUploadSizeBytes) {
    throw Errors.badRequest("The per-file limit cannot exceed the per-upload limit.");
  }
  if (input.maxCollectionSizeBytes > input.maxUploadSizeBytes) {
    throw Errors.badRequest("The collection size limit cannot exceed the per-upload limit.");
  }
  if (input.maxCollectionSizeBytes < input.maxFileSizeBytes) {
    throw Errors.badRequest("The collection size limit cannot be smaller than the per-file limit.");
  }
  if (!allowedExpirationHours.includes(defaultExpirationHours)) {
    throw Errors.badRequest("The default expiration must be one of the allowed expiration options.");
  }
  if (maxExpirationHours < defaultExpirationHours || allowedExpirationHours.some((hours) => hours > maxExpirationHours)) {
    throw Errors.badRequest("The maximum expiration must be at least the default and every allowed expiration.");
  }
  if (
    input.slug === "free" &&
    (maxExpirationHours > 1 || defaultExpirationHours > 1 || allowedExpirationHours.some((hours) => hours > 1))
  ) {
    throw Errors.badRequest("The Free plan is limited to a one-hour maximum expiration.");
  }
  if (input.isDefault && (input.priceCents !== 0 || !input.isActive || input.isComingSoon)) {
    throw Errors.badRequest(
      "The default guest plan must be active, free, and not marked coming soon.",
    );
  }
  return { ...input, allowedExpirationHours, downloadLimits, defaultExpirationHours, maxExpirationHours, allowedFileTypes };
}

async function syncEntitlements(client: PoolClient, planId: string, plan: PlanRecord): Promise<void> {
  const entries = [
    ...Object.entries(plan.features).map(([key, enabled]) => ({ key, enabled, limit: null as number | null })),
    { key: "max_file_size_bytes", enabled: true, limit: plan.maxFileSizeBytes },
    { key: "max_upload_size_bytes", enabled: true, limit: plan.maxUploadSizeBytes },
    { key: "max_files_per_upload", enabled: true, limit: plan.maxFilesPerUpload },
    { key: "max_collection_size_bytes", enabled: true, limit: plan.maxCollectionSizeBytes },
    { key: "default_expiration_hours", enabled: true, limit: plan.defaultExpirationHours },
    { key: "max_expiration_hours", enabled: true, limit: plan.maxExpirationHours },
  ];
  for (const entry of entries) {
    await client.query(
      `INSERT INTO entitlements (plan_id, feature_key, enabled, limit_value)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (plan_id, feature_key)
       DO UPDATE SET enabled = EXCLUDED.enabled, limit_value = EXCLUDED.limit_value`,
      [planId, entry.key, entry.enabled, entry.limit],
    );
  }
}

const PLAN_COLUMNS = `id, slug, name, description, price_cents, currency, billing_interval,
  max_file_size_bytes, max_upload_size_bytes, max_files_per_upload, max_collection_size_bytes,
  allowed_expiration_hours, default_expiration_hours, max_expiration_hours, allowed_file_types,
  download_limits, features, is_active, is_coming_soon, is_default, display_order`;

export async function createPlan(input: PlanInput, adminId: string, ipHash: string | null): Promise<PlanRecord> {
  const plan = normalize(input);
  const created = await withTransaction(async (client) => {
    const existing = await client.query("SELECT 1 FROM plans WHERE slug = $1", [plan.slug]);
    if (existing.rowCount) throw Errors.conflict("A plan with that slug already exists.");
    if (plan.isDefault) {
      await client.query("UPDATE plans SET is_default = false WHERE is_default = true");
    }
    const result = await client.query<{ id: string }>(
      `INSERT INTO plans (
         slug, name, description, price_cents, currency, billing_interval,
         max_file_size_bytes, max_upload_size_bytes, max_files_per_upload, max_collection_size_bytes,
         allowed_expiration_hours, default_expiration_hours, max_expiration_hours, allowed_file_types,
         download_limits, features, is_active, is_coming_soon, is_default, display_order
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
      [
        plan.slug,
        plan.name,
        plan.description ?? null,
        plan.priceCents,
        plan.currency.toUpperCase(),
        plan.billingInterval,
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
    const row = await client.query<Parameters<typeof mapPlan>[0]>(
      `SELECT ${PLAN_COLUMNS} FROM plans WHERE id = $1`,
      [result.rows[0].id],
    );
    const record = mapPlan(row.rows[0]);
    await syncEntitlements(client, record.id, record);
    return record;
  });
  await recordAudit({
    adminId,
    action: "plan.created",
    targetType: "plan",
    targetId: created.id,
    metadata: { slug: created.slug, name: created.name },
    ipHash,
  });
  return created;
}

export async function updatePlan(
  planId: string,
  input: PlanInput,
  adminId: string,
  ipHash: string | null,
): Promise<PlanRecord> {
  const plan = normalize(input);
  const updated = await withTransaction(async (client) => {
    const current = await client.query<{ id: string; is_default: boolean; is_active: boolean }>(
      "SELECT id, is_default, is_active FROM plans WHERE id = $1 FOR UPDATE",
      [planId],
    );
    if (!current.rows[0]) throw Errors.notFound("Plan not found.");
    const slugConflict = await client.query("SELECT 1 FROM plans WHERE slug = $1 AND id <> $2", [
      plan.slug,
      planId,
    ]);
    if (slugConflict.rowCount) throw Errors.conflict("A plan with that slug already exists.");
    if (plan.isDefault) {
      await client.query("UPDATE plans SET is_default = false WHERE is_default = true AND id <> $1", [planId]);
    }
    await client.query(
      `UPDATE plans SET slug=$2, name=$3, description=$4, price_cents=$5, currency=$6, billing_interval=$7,
         max_file_size_bytes=$8, max_upload_size_bytes=$9, max_files_per_upload=$10, max_collection_size_bytes=$11,
         allowed_expiration_hours=$12, default_expiration_hours=$13, max_expiration_hours=$14, allowed_file_types=$15,
         download_limits=$16, features=$17, is_active=$18, is_coming_soon=$19,
         is_default=$20, display_order=$21
       WHERE id = $1`,
      [
        planId,
        plan.slug,
        plan.name,
        plan.description ?? null,
        plan.priceCents,
        plan.currency.toUpperCase(),
        plan.billingInterval,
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
    const row = await client.query<Parameters<typeof mapPlan>[0]>(`SELECT ${PLAN_COLUMNS} FROM plans WHERE id = $1`, [
      planId,
    ]);
    const record = mapPlan(row.rows[0]);
    await syncEntitlements(client, record.id, record);
    return record;
  });
  await recordAudit({
    adminId,
    action: "plan.updated",
    targetType: "plan",
    targetId: planId,
    metadata: { slug: updated.slug, name: updated.name },
    ipHash,
  });
  return updated;
}

export async function deletePlan(planId: string, adminId: string, ipHash: string | null): Promise<void> {
  await withTransaction(async (client) => {
    const current = await client.query<{ id: string; is_default: boolean; slug: string }>(
      "SELECT id, is_default, slug FROM plans WHERE id = $1 FOR UPDATE",
      [planId],
    );
    if (!current.rows[0]) throw Errors.notFound("Plan not found.");
    if (current.rows[0].is_default) throw Errors.conflict("The default plan cannot be deleted.");
    const usage = await client.query<{ count: string }>(
      "SELECT count(*) FROM upload_sessions WHERE plan_id = $1",
      [planId],
    );
    if (Number(usage.rows[0].count) > 0) {
      throw Errors.conflict("This plan has been used by uploads. Deactivate it instead of deleting it.");
    }
    await client.query("DELETE FROM plans WHERE id = $1", [planId]);
  });
  await recordAudit({
    adminId,
    action: "plan.deleted",
    targetType: "plan",
    targetId: planId,
    ipHash,
  });
}

export async function listPlanUsage(): Promise<Record<string, number>> {
  const result = await query<{ plan_id: string; count: string }>(
    "SELECT plan_id, count(*) FROM upload_sessions WHERE plan_id IS NOT NULL GROUP BY plan_id",
  );
  return Object.fromEntries(result.rows.map((row) => [row.plan_id, Number(row.count)]));
}

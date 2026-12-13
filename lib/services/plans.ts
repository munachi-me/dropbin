import { query } from "@/lib/db";
import { ApiError, Errors } from "@/lib/errors";
import { getSettings, blockedExtensionSet } from "@/lib/services/settings";
import { extensionOf, formatBytes, hoursLabel } from "@/lib/utils";
import type { PlanRecord } from "@/lib/types";
import type { FileMetadataInput } from "@/lib/validation";

interface PlanRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  price_cents: number;
  currency: string;
  billing_interval: PlanRecord["billingInterval"];
  max_file_size_bytes: string | number;
  max_upload_size_bytes: string | number;
  max_files_per_upload: number;
  max_collection_size_bytes: string | number;
  allowed_expiration_hours: Array<string | number>;
  default_expiration_hours: string | number;
  max_expiration_hours: string | number;
  allowed_file_types: string[] | null;
  download_limits: number[];
  features: Record<string, boolean>;
  is_active: boolean;
  is_coming_soon: boolean;
  is_default: boolean;
  display_order: number;
}

export function mapPlan(row: PlanRow): PlanRecord {
  const allowedExpirationHours = (row.allowed_expiration_hours ?? []).map(Number);
  const isFree = row.slug === "free";
  const effectiveAllowed = isFree ? allowedExpirationHours.filter((hours) => hours <= 1) : allowedExpirationHours;
  const effectiveDefault = isFree
    ? effectiveAllowed.includes(Number(row.default_expiration_hours))
      ? Number(row.default_expiration_hours)
      : effectiveAllowed.includes(1)
        ? 1
        : (effectiveAllowed[0] ?? 1)
    : Number(row.default_expiration_hours);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    priceCents: row.price_cents,
    currency: row.currency,
    billingInterval: row.billing_interval,
    maxFileSizeBytes: Number(row.max_file_size_bytes),
    maxUploadSizeBytes: Number(row.max_upload_size_bytes),
    maxFilesPerUpload: row.max_files_per_upload,
    maxCollectionSizeBytes: Number(row.max_collection_size_bytes),
    allowedExpirationHours: isFree && effectiveAllowed.length === 0 ? [1] : effectiveAllowed,
    defaultExpirationHours: effectiveDefault,
    maxExpirationHours: isFree ? 1 : Number(row.max_expiration_hours),
    allowedFileTypes: row.allowed_file_types ?? [],
    downloadLimits: row.download_limits,
    features: row.features ?? {},
    isActive: row.is_active,
    isComingSoon: row.is_coming_soon,
    isDefault: row.is_default,
    displayOrder: row.display_order,
  };
}

const PLAN_COLUMNS = `id, slug, name, description, price_cents, currency, billing_interval,
  max_file_size_bytes, max_upload_size_bytes, max_files_per_upload, max_collection_size_bytes,
  allowed_expiration_hours, default_expiration_hours, max_expiration_hours, allowed_file_types,
  download_limits, features, is_active, is_coming_soon, is_default, display_order`;

export async function listPublicPlans(): Promise<PlanRecord[]> {
  const result = await query<PlanRow>(
    `SELECT ${PLAN_COLUMNS} FROM plans
     WHERE is_active = true OR is_coming_soon = true
     ORDER BY display_order, price_cents`,
  );
  return result.rows.map(mapPlan);
}

export async function listAllPlans(): Promise<PlanRecord[]> {
  const result = await query<PlanRow>(`SELECT ${PLAN_COLUMNS} FROM plans ORDER BY display_order, price_cents`);
  return result.rows.map(mapPlan);
}

export async function getPlanById(id: string): Promise<PlanRecord | null> {
  const result = await query<PlanRow>(`SELECT ${PLAN_COLUMNS} FROM plans WHERE id = $1`, [id]);
  return result.rows[0] ? mapPlan(result.rows[0]) : null;
}

export async function getPlanBySlug(slug: string): Promise<PlanRecord | null> {
  const result = await query<PlanRow>(`SELECT ${PLAN_COLUMNS} FROM plans WHERE slug = $1`, [slug]);
  return result.rows[0] ? mapPlan(result.rows[0]) : null;
}

export type GuestPlanReason =
  | "ready"
  | "alternate_plan"
  | "missing_free"
  | "free_inactive"
  | "free_coming_soon"
  | "free_paid"
  | "no_eligible_plan";

export interface GuestPlanStatus {
  eligible: boolean;
  plan: PlanRecord | null;
  freePlan: PlanRecord | null;
  reason: GuestPlanReason;
  defaultCount: number;
  plans: PlanRecord[];
}

export async function getGuestPlanStatus(): Promise<GuestPlanStatus> {
  const plans = await listAllPlans();
  const eligible = plans.filter(
    (plan) => plan.isActive && !plan.isComingSoon && plan.priceCents === 0,
  );
  const defaultEligible = eligible.filter((plan) => plan.isDefault);
  const plan = defaultEligible[0] ?? eligible[0] ?? null;
  const freePlan = plans.find((item) => item.slug === "free") ?? null;
  const defaultCount = plans.filter((item) => item.isDefault).length;

  let reason: GuestPlanReason = "ready";
  if (!plan) {
    if (!freePlan) reason = "missing_free";
    else if (!freePlan.isActive) reason = "free_inactive";
    else if (freePlan.isComingSoon) reason = "free_coming_soon";
    else if (freePlan.priceCents > 0) reason = "free_paid";
    else reason = "no_eligible_plan";
  } else if (!freePlan || !eligible.some((item) => item.id === freePlan.id)) {
    reason = "alternate_plan";
  }

  return { eligible: Boolean(plan), plan, freePlan, reason, defaultCount, plans };
}

export async function getGuestPlan(): Promise<PlanRecord> {
  const status = await getGuestPlanStatus();
  if (!status.plan) {
    throw new ApiError(
      503,
      "GUEST_PLAN_UNAVAILABLE",
      "Guest uploads are not configured for this deployment.",
    );
  }
  return status.plan;
}

export async function getEntitlements(planId: string) {
  const result = await query<{ feature_key: string; enabled: boolean; limit_value: string | null }>(
    "SELECT feature_key, enabled, limit_value FROM entitlements WHERE plan_id = $1",
    [planId],
  );
  return result.rows;
}

function assertAllowedFileType(name: string, allowedFileTypes: string[] | undefined): void {
  if (!allowedFileTypes || allowedFileTypes.length === 0) return;
  const extension = extensionOf(name);
  if (!extension || !allowedFileTypes.includes(extension)) {
    throw new ApiError(
      400,
      "FILE_TYPE_NOT_ALLOWED",
      `"${name}" is not an allowed file type on this plan.`,
    );
  }
}

function assertExpiration(plan: PlanRecord, expirationHours: number): void {
  if (!Number.isFinite(expirationHours) || expirationHours <= 0) {
    throw new ApiError(400, "PLAN_EXPIRATION", "Choose a valid expiration time.");
  }
  if (expirationHours > plan.maxExpirationHours) {
    throw new ApiError(
      400,
      "PLAN_EXPIRATION_MAX",
      `${plan.name} allows a maximum expiration of ${hoursLabel(plan.maxExpirationHours)}.`,
    );
  }
  if (!plan.allowedExpirationHours.includes(expirationHours)) {
    throw new ApiError(400, "PLAN_EXPIRATION", "Choose one of the expiration options available on this plan.");
  }
}

export async function validateUploadRequest(
  plan: PlanRecord,
  files: FileMetadataInput[],
  settings: {
    mode: "individual" | "collection";
    expirationHours: number;
    downloadLimit: number | null;
    password?: string;
  },
): Promise<{ totalBytes: number }> {
  const platform = await getSettings();
  const blocked = blockedExtensionSet(platform);

  if (files.length === 0) throw Errors.badRequest("Add at least one file.");
  if (files.length > plan.maxFilesPerUpload) {
    throw new ApiError(
      400,
      "PLAN_FILE_LIMIT",
      `This plan allows up to ${plan.maxFilesPerUpload} files per upload.`,
    );
  }
  if (settings.mode === "collection" && plan.features.collections === false) {
    throw new ApiError(403, "PLAN_FEATURE", "Collections are not available on this plan.");
  }
  if (settings.password && plan.features.passwordProtection === false) {
    throw new ApiError(403, "PLAN_FEATURE", "Password protection is not available on this plan.");
  }
  assertExpiration(plan, settings.expirationHours);
  const unlimitedAllowed = plan.downloadLimits.includes(0);
  if (settings.downloadLimit === null && !unlimitedAllowed) {
    throw new ApiError(400, "PLAN_DOWNLOAD_LIMIT", "Unlimited downloads are not available on this plan.");
  }
  if (settings.downloadLimit !== null && !plan.downloadLimits.includes(settings.downloadLimit)) {
    throw new ApiError(400, "PLAN_DOWNLOAD_LIMIT", "Choose one of the download limits available on this plan.");
  }

  let totalBytes = 0;
  for (const file of files) {
    if (file.size > plan.maxFileSizeBytes) {
      throw new ApiError(
        413,
        "FILE_TOO_LARGE",
        `"${file.name}" is larger than the ${formatBytes(plan.maxFileSizeBytes)} per-file limit.`,
      );
    }
    const extension = extensionOf(file.name);
    if (extension && blocked.has(extension)) {
      throw new ApiError(400, "BLOCKED_FILE_TYPE", `Files with the .${extension} extension are not allowed.`);
    }
    assertAllowedFileType(file.name, plan.allowedFileTypes);
    totalBytes += file.size;
  }
  const uploadLimit = Math.min(
    plan.maxUploadSizeBytes,
    settings.mode === "collection" ? plan.maxCollectionSizeBytes : plan.maxUploadSizeBytes,
  );
  if (totalBytes > uploadLimit) {
    throw new ApiError(
      413,
      "UPLOAD_TOO_LARGE",
      `The selected files total ${formatBytes(totalBytes)}, which exceeds the ${formatBytes(
        uploadLimit,
      )} maximum aggregate upload size on ${plan.name}. Remove files or choose a smaller set.`,
    );
  }
  return { totalBytes };
}

export async function validateAddition(
  session: {
    max_files: number;
    max_file_size_bytes: string | number;
    max_total_size_bytes: string | number;
    file_count: number;
    total_bytes: string | number;
    allowed_file_types?: string[] | null;
  },
  files: FileMetadataInput[],
): Promise<{ totalBytes: number }> {
  const platform = await getSettings();
  const blocked = blockedExtensionSet(platform);
  const currentCount = Number(session.file_count);
  const currentBytes = Number(session.total_bytes);
  const maxFiles = Number(session.max_files);
  const maxFileSize = Number(session.max_file_size_bytes);
  const maxTotal = Number(session.max_total_size_bytes);

  if (currentCount + files.length > maxFiles) {
    throw new ApiError(
      400,
      "UPLOAD_FILE_LIMIT",
      `This upload was created with a limit of ${maxFiles} files. Delete files before adding more.`,
    );
  }
  let addedBytes = 0;
  for (const file of files) {
    if (file.size > maxFileSize) {
      throw new ApiError(
        413,
        "FILE_TOO_LARGE",
        `"${file.name}" is larger than this upload's ${formatBytes(maxFileSize)} per-file limit.`,
      );
    }
    const extension = extensionOf(file.name);
    if (extension && blocked.has(extension)) {
      throw new ApiError(400, "BLOCKED_FILE_TYPE", `Files with the .${extension} extension are not allowed.`);
    }
    assertAllowedFileType(file.name, session.allowed_file_types ?? []);
    addedBytes += file.size;
  }
  if (currentBytes + addedBytes > maxTotal) {
    throw new ApiError(
      413,
      "UPLOAD_TOO_LARGE",
      `Adding these files would bring the collection to ${formatBytes(
        currentBytes + addedBytes,
      )}, above the original ${formatBytes(maxTotal)} aggregate limit. Remove files before adding more.`,
    );
  }
  return { totalBytes: addedBytes };
}

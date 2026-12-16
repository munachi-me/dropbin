import { z } from "zod";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MIME = /^[a-zA-Z0-9][a-zA-Z0-9!#$&^_.+-]*\/[a-zA-Z0-9][a-zA-Z0-9!#$&^_.+-]*$/;

export const filenameSchema = z
  .string()
  .trim()
  .min(1, "File name is required")
  .max(255, "File name must be 255 characters or fewer")
  .refine((value) => !CONTROL_CHARS.test(value), "File name contains invalid characters")
  .refine((value) => !value.includes("/") && !value.includes("\\"), "File name cannot contain paths");

export const mimeTypeSchema = z.string().trim().min(1).max(150).regex(MIME, "Invalid MIME type");

export const fileMetadataSchema = z.object({
  name: filenameSchema,
  size: z.coerce.number().int().positive("File must not be empty"),
  type: mimeTypeSchema.default("application/octet-stream"),
});

export type FileMetadataInput = z.infer<typeof fileMetadataSchema>;

export const uploadSettingsSchema = z.object({
  mode: z.enum(["individual", "collection"]),
  collectionName: z.string().trim().max(120).optional(),
  expirationHours: z.coerce.number().positive().optional(),
  downloadLimit: z.union([z.coerce.number().int().positive(), z.null()]).default(null),
  password: z.string().min(6, "Password must be at least 6 characters").max(128).optional(),
});

export const initUploadSchema = z.object({
  planSlug: z.string().trim().max(60).optional(),
  files: z.array(fileMetadataSchema).min(1, "Add at least one file").max(100),
  settings: uploadSettingsSchema,
});

export const completeUploadSchema = z.object({
  uploadId: z.string().uuid(),
  uploadSecret: z.string().min(20),
  fileIds: z.array(z.string().uuid()).optional(),
});

export const abortUploadSchema = z.object({
  uploadId: z.string().uuid(),
  uploadSecret: z.string().min(20),
});

export const addFilesSchema = z.object({
  files: z.array(fileMetadataSchema).min(1, "Add at least one file").max(100),
});

export const addFilesCompleteSchema = z.object({
  fileIds: z.array(z.string().uuid()).min(1),
});

export const deleteFilesSchema = z.object({
  fileIds: z.array(z.string().uuid()).min(1).max(100),
});

export const clearRecordsSchema = z
  .object({
    scope: z.enum(["selected", "filtered", "all"]),
    ids: z.array(z.string().uuid()).max(100).optional(),
    filters: z
      .object({
        q: z.string().trim().max(200).optional(),
        status: z.string().trim().max(40).optional(),
        mode: z.string().trim().max(20).optional(),
        kind: z.string().trim().max(20).optional(),
        includeDeleted: z.union([z.boolean(), z.literal("1"), z.literal("0")]).optional(),
        action: z.string().trim().max(120).optional(),
        adminId: z.string().uuid().optional(),
      })
      .optional(),
    confirmation: z.string().max(40).optional(),
  })
  .superRefine((value, context) => {
    if (value.scope === "selected" && (!value.ids || value.ids.length === 0)) {
      context.addIssue({ code: "custom", path: ["ids"], message: "Select at least one record." });
    }
    if (value.scope === "all" && value.confirmation !== "CLEAR RECORDS") {
      context.addIssue({
        code: "custom",
        path: ["confirmation"],
        message: 'Type "CLEAR RECORDS" to confirm clearing all eligible records.',
      });
    }
  });

export const passwordSchema = z.object({
  password: z.string().max(128).optional(),
});

export const downloadAuthSchema = z.object({
  unlock: z.string().max(2048).optional(),
});

export const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(200),
});

export const adminCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters")
    .max(80)
    .regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, underscores or hyphens"),
  displayName: z.string().trim().max(120).optional(),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(200)
    .regex(/[A-Za-z]/, "Password must include a letter")
    .regex(/[0-9]/, "Password must include a number"),
  roleSlug: z.string().trim().min(1),
});

export const adminUpdateSchema = z.object({
  displayName: z.string().trim().max(120).optional(),
  roleSlug: z.string().trim().min(1).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(200)
    .regex(/[A-Za-z]/, "Password must include a letter")
    .regex(/[0-9]/, "Password must include a number")
    .optional(),
});

export const planSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and hyphens"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  priceCents: z.coerce.number().int().min(0).max(100_000_000),
  currency: z.string().trim().length(3).default("USD"),
  billingInterval: z.enum(["month", "year", "one_time"]).default("month"),
  maxFileSizeBytes: z.coerce.number().int().positive(),
  maxUploadSizeBytes: z.coerce.number().int().positive(),
  maxFilesPerUpload: z.coerce.number().int().positive().max(1000),
  maxCollectionSizeBytes: z.coerce.number().int().positive(),
  allowedExpirationHours: z.array(z.coerce.number().positive()).min(1),
  defaultExpirationHours: z.coerce.number().positive().optional(),
  maxExpirationHours: z.coerce.number().positive().optional(),
  allowedFileTypes: z.array(z.string().trim().min(1).max(20)).max(100).optional(),
  downloadLimits: z.array(z.coerce.number().int().min(0)).min(1),
  features: z.record(z.string(), z.boolean()).default({}),
  isActive: z.boolean().default(true),
  isComingSoon: z.boolean().default(false),
  displayOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isDefault: z.boolean().default(false),
});

export const cleanupActionSchema = z.object({
  action: z.enum(["run", "retry"]),
});

export const settingsSchema = z.object({
  managementLinkTtlHours: z.coerce.number().int().min(1).max(720),
  cleanupBatchSize: z.coerce.number().int().min(1).max(500),
  blockedExtensions: z.array(z.string().trim().min(1).max(20)).max(100),
});

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  subject: z.string().trim().min(3).max(160),
  message: z.string().trim().min(10).max(5000),
});

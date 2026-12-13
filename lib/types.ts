export type RoleSlug = "super_admin" | "administrator" | "file_manager" | "support" | "analyst";

export interface AdminUser {
  id: string;
  username: string;
  displayName: string | null;
  role: { id: string; slug: RoleSlug | string; name: string };
  permissions: string[];
  isBootstrap: boolean;
  status: "active" | "suspended";
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PlanRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: "month" | "year" | "one_time";
  maxFileSizeBytes: number;
  maxUploadSizeBytes: number;
  maxFilesPerUpload: number;
  maxCollectionSizeBytes: number;
  allowedExpirationHours: number[];
  defaultExpirationHours: number;
  maxExpirationHours: number;
  allowedFileTypes: string[];
  downloadLimits: number[];
  features: Record<string, boolean>;
  isActive: boolean;
  isComingSoon: boolean;
  isDefault: boolean;
  displayOrder: number;
}

export interface UploadItem {
  id: string;
  name: string;
  size: number;
  type: string;
  upload: { url: string; fields: Record<string, string> };
}

export interface PublicShareFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  downloadCount: number;
  createdAt: string;
}

export type PublicShareReason = "expired" | "revoked" | "limit_reached" | "empty" | "deleted";

export interface PublicShareInfo {
  available: boolean;
  canDownload: boolean;
  /** True when the resource exists but its details are withheld until unlock. */
  locked: boolean;
  reason?: PublicShareReason;
  kind: "file" | "collection";
  token: string;
  /** Only populated after a successful unlock, or for unprotected active links. */
  title?: string;
  collectionName?: string | null;
  files: PublicShareFile[];
  totalBytes: number;
  expiresAt: string | null;
  createdAt: string | null;
  hasPassword: boolean;
  downloadLimit: number | null;
  downloadCount: number;
  remainingDownloads: number | null;
  mode: "individual" | "collection";
}

export interface ManagedFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  status: string;
  downloadCount: number;
  createdAt: string;
  expiresAt: string;
}

export interface ManagedShareLink {
  id: string;
  kind: "file" | "collection";
  url: string;
  fileId: string | null;
  status: string;
  downloadLimit: number | null;
  downloadCount: number;
  expiresAt: string;
}

export interface ManagedSession {
  sessionId: string;
  mode: "individual" | "collection";
  status: string;
  collection: { id: string; name: string; fileCount: number; totalBytes: number } | null;
  files: ManagedFile[];
  shareLinks: ManagedShareLink[];
  createdAt: string;
  expiresAt: string;
  publicLinkExpired: boolean;
  publicLinkStatus: "active" | "revoked" | "expired" | "none";
  managementExpiresAt: string;
  managementExpired: boolean;
  passwordProtected: boolean;
  downloadLimit: number | null;
  maxFiles: number;
  maxFileSizeBytes: number;
  maxTotalSizeBytes: number;
  totalBytes: number;
  fileCount: number;
  canAddFiles: boolean;
  addFilesBlockedReason: string | null;
  plan: { name: string; slug: string } | null;
}

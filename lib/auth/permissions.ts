export const PERMISSIONS = [
  { key: "dashboard.view", description: "View the admin dashboard" },
  { key: "files.view", description: "View all files and upload sessions" },
  { key: "files.delete", description: "Delete files and uploads" },
  { key: "collections.view", description: "View all collections" },
  { key: "collections.delete", description: "Delete collections" },
  { key: "uploads.view", description: "View upload sessions" },
  { key: "links.revoke", description: "Revoke public share links" },
  { key: "cleanup.view", description: "View cleanup status" },
  { key: "cleanup.run", description: "Run cleanup and retry failed deletions" },
  { key: "admins.view", description: "View administrators" },
  { key: "admins.manage", description: "Create, suspend and remove administrators" },
  { key: "plans.view", description: "View plans" },
  { key: "plans.manage", description: "Create and edit plans" },
  { key: "settings.view", description: "View platform settings" },
  { key: "settings.manage", description: "Change platform settings" },
  { key: "audit.view", description: "View audit logs" },
  { key: "audit.clear", description: "Clear eligible historical audit entries" },
  { key: "analytics.view", description: "View usage analytics" },
  { key: "contact.view", description: "View contact messages" },
  { key: "records.clear", description: "Clear eligible historical operational records" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const ROLE_DEFINITIONS: Record<
  string,
  { name: string; description: string; permissions: PermissionKey[] }
> = {
  super_admin: {
    name: "Super Admin",
    description: "Complete platform access, including administrator management.",
    permissions: PERMISSIONS.map((permission) => permission.key),
  },
  administrator: {
    name: "Administrator",
    description: "Platform operations, files, collections, plans and settings.",
    permissions: PERMISSIONS.filter((permission) => !permission.key.startsWith("admins.")).map(
      (permission) => permission.key,
    ),
  },
  file_manager: {
    name: "File Manager",
    description: "File and collection management with cleanup access.",
    permissions: [
      "dashboard.view",
      "files.view",
      "files.delete",
      "collections.view",
      "collections.delete",
      "uploads.view",
      "links.revoke",
      "cleanup.view",
      "cleanup.run",
      "analytics.view",
      "records.clear",
    ],
  },
  support: {
    name: "Support",
    description: "Read-only access to uploads, files and audit history.",
    permissions: [
      "dashboard.view",
      "files.view",
      "collections.view",
      "uploads.view",
      "audit.view",
      "analytics.view",
    ],
  },
  analyst: {
    name: "Analyst",
    description: "Read-only analytics, plans and platform records.",
    permissions: [
      "dashboard.view",
      "files.view",
      "collections.view",
      "plans.view",
      "audit.view",
      "analytics.view",
    ],
  },
};

export function hasPermission(permissions: string[], permission: string): boolean {
  return permissions.includes(permission);
}

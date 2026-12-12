import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { query, withTransaction } from "@/lib/db";
import {
  hashIp,
  hashPassword,
  randomToken,
  sha256,
  signSessionId,
  verifyPassword,
  verifySessionSignature,
} from "@/lib/crypto";
import { ApiError, Errors } from "@/lib/errors";
import { appUrl } from "@/lib/env";
import { enforceRateLimit, clearRateLimit } from "@/lib/rate-limit";
import { ensureBootstrap } from "@/lib/services/bootstrap";
import { recordAudit } from "@/lib/services/audit";
import { PERMISSIONS } from "@/lib/auth/permissions";
import type { AdminUser } from "@/lib/types";

export const ADMIN_SESSION_COOKIE = "dropbin_admin_session";
export const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;

interface AdminRow {
  id: string;
  username: string;
  display_name: string | null;
  password_hash: string;
  role_id: string;
  role_slug: string;
  role_name: string;
  status: "active" | "suspended";
  is_bootstrap: boolean;
  last_login_at: Date | null;
  created_at: Date;
}

const ADMIN_SELECT = `a.id, a.username, a.display_name, a.password_hash, a.role_id,
  r.slug AS role_slug, r.name AS role_name, a.status, a.is_bootstrap, a.last_login_at, a.created_at
  FROM admins a JOIN roles r ON r.id = a.role_id`;

async function permissionsForRole(roleId: string, roleSlug: string): Promise<string[]> {
  if (roleSlug === "super_admin") return PERMISSIONS.map((permission) => permission.key);
  const result = await query<{ key: string }>(
    `SELECT p.key FROM admin_role_permissions arp
     JOIN permissions p ON p.id = arp.permission_id
     WHERE arp.role_id = $1 ORDER BY p.key`,
    [roleId],
  );
  return result.rows.map((row) => row.key);
}

function toAdminUser(row: AdminRow, permissions: string[]): AdminUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: { id: row.role_id, slug: row.role_slug, name: row.role_name },
    permissions,
    isBootstrap: row.is_bootstrap,
    status: row.status,
    lastLoginAt: row.last_login_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function getAdminById(adminId: string): Promise<AdminUser | null> {
  const result = await query<AdminRow>(`SELECT ${ADMIN_SELECT} WHERE a.id = $1`, [adminId]);
  const row = result.rows[0];
  if (!row) return null;
  return toAdminUser(row, await permissionsForRole(row.role_id, row.role_slug));
}

export function sessionCookieValue(sessionId: string): string {
  return `${sessionId}.${signSessionId(sessionId)}`;
}

export function adminCookieOptions() {
  const secure = appUrl().startsWith("https://") || process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
}

export function setAdminSessionCookie(response: NextResponse, sessionId: string): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, sessionCookieValue(sessionId), adminCookieOptions());
}

export function clearAdminSessionCookie(response: NextResponse): void {
  response.cookies.set(ADMIN_SESSION_COOKIE, "", { ...adminCookieOptions(), maxAge: 0 });
}

export async function loginAdmin(
  username: string,
  password: string,
  context: { ip: string | null; userAgent: string | null },
): Promise<{ admin: AdminUser; sessionId: string; expiresAt: Date }> {
  await ensureBootstrap();
  const normalized = username.trim().toLowerCase();
  const ipHash = hashIp(context.ip);
  const rateKey = `admin_login:${ipHash ?? "unknown"}:${normalized}`;
  await enforceRateLimit(rateKey, 5, 15 * 60);

  const result = await query<AdminRow>(
    `SELECT ${ADMIN_SELECT} WHERE lower(a.username) = lower($1)`,
    [normalized],
  );
  const row = result.rows[0];
  const valid = row ? await verifyPassword(password, row.password_hash) : false;
  if (!row || !valid) {
    await recordAudit({
      actor: "system",
      action: "admin.login_failed",
      metadata: { username: normalized },
      ipHash,
    });
    throw Errors.unauthorized("Invalid username or password.");
  }
  if (row.status !== "active") {
    throw new ApiError(403, "ACCOUNT_SUSPENDED", "This administrator account is suspended.");
  }

  const sessionId = randomToken(32);
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000);
  await query(
    `INSERT INTO admin_sessions (admin_id, token_hash, expires_at, ip_hash, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [row.id, sha256(sessionId), expiresAt, ipHash, context.userAgent?.slice(0, 300) ?? null],
  );
  await query("UPDATE admins SET last_login_at = now() WHERE id = $1", [row.id]);
  await clearRateLimit(rateKey);
  await recordAudit({
    adminId: row.id,
    action: "admin.login",
    targetType: "admin",
    targetId: row.id,
    ipHash,
  });
  const admin = toAdminUser(row, await permissionsForRole(row.role_id, row.role_slug));
  return { admin, sessionId, expiresAt };
}

export async function logoutAdmin(sessionId: string | null): Promise<void> {
  if (!sessionId) return;
  const result = await query<{ admin_id: string }>(
    `UPDATE admin_sessions SET revoked_at = now()
     WHERE token_hash = $1 AND revoked_at IS NULL
     RETURNING admin_id`,
    [sha256(sessionId)],
  );
  if (result.rows[0]) {
    await recordAudit({
      adminId: result.rows[0].admin_id,
      action: "admin.logout",
      targetType: "admin",
      targetId: result.rows[0].admin_id,
    });
  }
}

export async function getCurrentAdmin(): Promise<AdminUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!raw) return null;
  const index = raw.lastIndexOf(".");
  if (index <= 0) return null;
  const sessionId = raw.slice(0, index);
  const signature = raw.slice(index + 1);
  if (!verifySessionSignature(sessionId, signature)) return null;

  const result = await query<AdminRow & { expires_at: Date; revoked_at: Date | null }>(
    `SELECT a.id, a.username, a.display_name, a.password_hash, a.role_id,
       r.slug AS role_slug, r.name AS role_name, a.status, a.is_bootstrap, a.last_login_at, a.created_at,
       s.expires_at, s.revoked_at
     FROM admin_sessions s JOIN admins a ON a.id = s.admin_id JOIN roles r ON r.id = a.role_id
     WHERE s.token_hash = $1`,
    [sha256(sessionId)],
  );
  const row = result.rows[0];
  if (!row || row.revoked_at || row.expires_at.getTime() <= Date.now() || row.status !== "active") {
    return null;
  }
  await query(
    "UPDATE admin_sessions SET last_seen_at = now() WHERE token_hash = $1 AND last_seen_at < now() - interval '5 minutes'",
    [sha256(sessionId)],
  );
  return toAdminUser(row, await permissionsForRole(row.role_id, row.role_slug));
}

export async function requireApiAdmin(permission?: string): Promise<AdminUser> {
  const admin = await getCurrentAdmin();
  if (!admin) throw Errors.unauthorized();
  if (permission && !admin.permissions.includes(permission)) throw Errors.forbidden();
  return admin;
}

export async function requirePageAdmin(permission?: string): Promise<AdminUser> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/admin/login");
  if (permission && !admin.permissions.includes(permission)) redirect("/admin?denied=1");
  return admin;
}

export function getSessionIdFromCookieValue(raw: string | undefined): string | null {
  if (!raw) return null;
  const index = raw.lastIndexOf(".");
  if (index <= 0) return null;
  const sessionId = raw.slice(0, index);
  return verifySessionSignature(sessionId, raw.slice(index + 1)) ? sessionId : null;
}

export async function listAdmins(): Promise<AdminUser[]> {
  const result = await query<AdminRow>(`SELECT ${ADMIN_SELECT} ORDER BY a.created_at ASC`);
  return Promise.all(
    result.rows.map(async (row) => toAdminUser(row, await permissionsForRole(row.role_id, row.role_slug))),
  );
}

export async function listRoles() {
  const roles = await query<{ id: string; slug: string; name: string; description: string | null }>(
    "SELECT id, slug, name, description FROM roles ORDER BY CASE slug WHEN 'super_admin' THEN 0 WHEN 'administrator' THEN 1 ELSE 2 END, name",
  );
  const permissions = await query<{ role_id: string; key: string }>(
    `SELECT arp.role_id, p.key FROM admin_role_permissions arp JOIN permissions p ON p.id = arp.permission_id`,
  );
  return roles.rows.map((role) => ({
    ...role,
    permissions: permissions.rows.filter((row) => row.role_id === role.id).map((row) => row.key),
  }));
}

async function activeSuperAdminCount(client: PoolClient): Promise<number> {
  const result = await client.query<{ count: string }>(
    `SELECT count(*) FROM admins a JOIN roles r ON r.id = a.role_id
     WHERE r.slug = 'super_admin' AND a.status = 'active'`,
  );
  return Number(result.rows[0].count);
}

async function roleBySlug(slug: string): Promise<{ id: string; slug: string }> {
  const result = await query<{ id: string; slug: string }>("SELECT id, slug FROM roles WHERE slug = $1", [slug]);
  if (!result.rows[0]) throw Errors.badRequest("Unknown role.");
  return result.rows[0];
}

export async function createAdmin(
  input: { username: string; displayName?: string; password: string; roleSlug: string },
  actor: AdminUser,
  ipHash: string | null,
): Promise<AdminUser> {
  if (!actor.permissions.includes("admins.manage")) throw Errors.forbidden();
  if (input.roleSlug === "super_admin" && actor.role.slug !== "super_admin") {
    throw Errors.forbidden("Only a super admin can create another super admin.");
  }
  const role = await roleBySlug(input.roleSlug);
  const exists = await query("SELECT 1 FROM admins WHERE lower(username) = lower($1)", [input.username]);
  if (exists.rowCount) throw Errors.conflict("An administrator with that username already exists.");
  const passwordHash = await hashPassword(input.password);
  const result = await query<{ id: string }>(
    `INSERT INTO admins (username, display_name, password_hash, role_id, status, created_by, password_changed_at)
     VALUES ($1, $2, $3, $4, 'active', $5, now()) RETURNING id`,
    [input.username.toLowerCase(), input.displayName ?? null, passwordHash, role.id, actor.id],
  );
  await recordAudit({
    adminId: actor.id,
    action: "admin.created",
    targetType: "admin",
    targetId: result.rows[0].id,
    metadata: { username: input.username, role: role.slug },
    ipHash,
  });
  const created = await getAdminById(result.rows[0].id);
  if (!created) throw Errors.internal();
  return created;
}

export async function updateAdmin(
  targetId: string,
  input: { displayName?: string; roleSlug?: string; status?: "active" | "suspended"; password?: string },
  actor: AdminUser,
  ipHash: string | null,
): Promise<AdminUser> {
  if (!actor.permissions.includes("admins.manage")) throw Errors.forbidden();
  if (targetId === actor.id && input.status === "suspended") {
    throw Errors.conflict("You cannot suspend your own account.");
  }
  if (input.roleSlug === "super_admin" && actor.role.slug !== "super_admin") {
    throw Errors.forbidden("Only a super admin can assign the super admin role.");
  }

  const updated = await withTransaction(async (client) => {
    const target = await client.query<AdminRow>(`SELECT ${ADMIN_SELECT} WHERE a.id = $1 FOR UPDATE`, [targetId]);
    const row = target.rows[0];
    if (!row) throw Errors.notFound("Administrator not found.");
    const newRole = input.roleSlug ? await client.query<{ id: string; slug: string }>(
      "SELECT id, slug FROM roles WHERE slug = $1",
      [input.roleSlug],
    ) : null;
    if (input.roleSlug && !newRole?.rows[0]) throw Errors.badRequest("Unknown role.");

    const nextRoleSlug = newRole?.rows[0]?.slug ?? row.role_slug;
    const nextStatus = input.status ?? row.status;
    if (row.role_slug === "super_admin" && (nextRoleSlug !== "super_admin" || nextStatus !== "active")) {
      const count = await activeSuperAdminCount(client);
      if (count <= 1) {
        throw Errors.conflict("The last active super admin cannot be demoted or suspended.");
      }
    }

    const passwordHash = input.password ? await hashPassword(input.password) : null;
    await client.query(
      `UPDATE admins SET
         display_name = COALESCE($1, display_name),
         role_id = COALESCE($2, role_id),
         status = COALESCE($3, status),
         password_hash = COALESCE($4, password_hash),
         password_changed_at = CASE WHEN $4 IS NULL THEN password_changed_at ELSE now() END
       WHERE id = $5`,
      [
        input.displayName ?? null,
        newRole?.rows[0]?.id ?? null,
        input.status ?? null,
        passwordHash,
        targetId,
      ],
    );
    if (input.status === "suspended" || input.password) {
      await client.query(
        "UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL",
        [targetId],
      );
    }
    return targetId;
  });

  await recordAudit({
    adminId: actor.id,
    action: "admin.updated",
    targetType: "admin",
    targetId: updated,
    metadata: {
      role: input.roleSlug,
      status: input.status,
      passwordReset: Boolean(input.password),
      displayNameChanged: input.displayName !== undefined,
    },
    ipHash,
  });
  const admin = await getAdminById(updated);
  if (!admin) throw Errors.internal();
  return admin;
}

export async function deleteAdmin(targetId: string, actor: AdminUser, ipHash: string | null): Promise<void> {
  if (!actor.permissions.includes("admins.manage")) throw Errors.forbidden();
  if (targetId === actor.id) throw Errors.conflict("You cannot remove your own account.");
  await withTransaction(async (client) => {
    const target = await client.query<AdminRow>(`SELECT ${ADMIN_SELECT} WHERE a.id = $1 FOR UPDATE`, [targetId]);
    const row = target.rows[0];
    if (!row) throw Errors.notFound("Administrator not found.");
    if (row.role_slug === "super_admin") {
      const count = await activeSuperAdminCount(client);
      if (count <= 1) throw Errors.conflict("The last active super admin cannot be removed.");
    }
    await client.query("DELETE FROM admins WHERE id = $1", [targetId]);
  });
  await recordAudit({
    adminId: actor.id,
    action: "admin.removed",
    targetType: "admin",
    targetId,
    ipHash,
  });
}

export async function changeOwnPassword(
  adminId: string,
  currentPassword: string,
  newPassword: string,
  ipHash: string | null,
): Promise<void> {
  const result = await query<{ password_hash: string }>("SELECT password_hash FROM admins WHERE id = $1", [adminId]);
  if (!result.rows[0] || !(await verifyPassword(currentPassword, result.rows[0].password_hash))) {
    throw Errors.unauthorized("Current password is incorrect.");
  }
  const hash = await hashPassword(newPassword);
  await query("UPDATE admins SET password_hash = $1, password_changed_at = now() WHERE id = $2", [hash, adminId]);
  await query("UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL", [adminId]);
  await recordAudit({ adminId, action: "admin.password_changed", targetType: "admin", targetId: adminId, ipHash });
}

export async function getAdminActivity(adminId: string, limit = 20) {
  const result = await query<{
    id: string;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT id, action, target_type, target_id, metadata, created_at
     FROM audit_logs WHERE admin_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [adminId, limit],
  );
  return result.rows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: row.metadata ?? {},
    createdAt: row.created_at.toISOString(),
  }));
}

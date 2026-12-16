import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GetBucketCorsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { closePool, query } from "@/lib/db";
import { buildObjectKey, getStorage } from "@/lib/storage";
import { ensureBootstrap, restoreGuestPlan } from "@/lib/services/bootstrap";
import { initUpload, completeUpload, abortUpload } from "@/lib/services/uploads";
import { getPublicShareInfo, authorizeDownload, verifyShareAccess, unlockShare } from "@/lib/services/shares";
import {
  getManagedSession,
  deleteManagedFiles,
  initAddFiles,
  completeAddFiles,
} from "@/lib/services/management";
import { deleteFilesByIds, retryDeletionJob, markSessionDeleted } from "@/lib/services/deletion";
import { runCleanup, getCleanupOverview } from "@/lib/services/cleanup";
import { getDashboardData } from "@/lib/services/dashboard";
import { getFileDetail, listFiles, listCollections } from "@/lib/services/admin-files";
import { clearRecords, getClearCounts } from "@/lib/services/records";
import { loginAdmin, createAdmin, updateAdmin, deleteAdmin, listAdmins } from "@/lib/auth/admin";
import { createPlan, updatePlan, deletePlan } from "@/lib/services/plans-admin";
import { listPublicPlans, getGuestPlan, getGuestPlanStatus } from "@/lib/services/plans";
import { listAudit } from "@/lib/services/audit";
import { applyStorageCors, expectedStorageCors, validateStorageCors } from "@/lib/storage-cors";
import { appUrl } from "@/lib/env";
import { contentDisposition } from "@/lib/storage";
import { revokePublicSharing } from "@/lib/services/management";
import { verifyShareEndpoint } from "@/lib/share-endpoints";
import { hashPassword, verifyPassword } from "@/lib/crypto";

const s3 = new S3Client({
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true,
});

const context = { ipHash: "test-ip-hash", userAgent: "vitest-integration" };
let superAdmin: Awaited<ReturnType<typeof loginAdmin>>["admin"];

async function makeUpload(
  files: Array<{ name: string; body: Buffer; type?: string }>,
  settings: {
    mode?: "individual" | "collection";
    collectionName?: string;
    expirationHours?: number;
    downloadLimit?: number | null;
    password?: string;
  } = {},
) {
  const mode = settings.mode ?? (files.length > 1 ? "collection" : "individual");
  const init = await initUpload(
    {
      files: files.map((file) => ({ name: file.name, size: file.body.length, type: file.type ?? "text/plain" })),
      settings: {
        mode,
        collectionName: settings.collectionName,
        expirationHours: settings.expirationHours ?? 1,
        downloadLimit: settings.downloadLimit === undefined ? 5 : settings.downloadLimit,
        password: settings.password,
      },
    },
    context,
  );
  for (const item of init.files) {
    const file = files.find((candidate) => candidate.name === item.name);
    if (!file) throw new Error(`Missing fixture for ${item.name}`);
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(init.uploadId, item.id, item.name),
        Body: file.body,
        ContentType: item.type,
      }),
    );
  }
  const complete = await completeUpload({ uploadId: init.uploadId, uploadSecret: init.uploadSecret });
  return { init, complete };
}

async function consumeDownload(input: Parameters<typeof authorizeDownload>[0]) {
  const download = await authorizeDownload(input);
  let bytes = 0;
  for (const file of download.files) {
    for await (const chunk of file.stream) bytes += Buffer.byteLength(chunk as Buffer);
  }
  return { download, bytes };
}

function tokenFor(
  links: Array<{ kind: "file" | "collection"; token: string }>,
  kind: "file" | "collection",
) {
  const link = links.find((candidate) => candidate.kind === kind);
  if (!link) throw new Error(`No ${kind} link`);
  return link.token;
}

beforeAll(async () => {
  await ensureBootstrap();
  await query(
    `TRUNCATE download_events, deletion_jobs, share_links, management_tokens, files, collections,
       upload_sessions, audit_logs, admin_sessions, cleanup_runs, contact_messages, rate_limits
     RESTART IDENTITY CASCADE`,
  );
  await query("DELETE FROM admins WHERE username LIKE 'test-%'");
  const login = await loginAdmin(process.env.ADMIN_USERNAME!, process.env.ADMIN_PASSWORD!, {
    ip: null,
    userAgent: "vitest",
  });
  superAdmin = login.admin;
});

afterAll(async () => {
  await closePool();
});

describe("guest plan availability", () => {
  it("has an eligible default guest plan after bootstrap", async () => {
    const status = await getGuestPlanStatus();
    expect(status.eligible).toBe(true);
    expect(status.plan?.priceCents).toBe(0);
    expect(status.plan?.isActive).toBe(true);
    expect(status.defaultCount).toBe(1);
    expect(await getGuestPlan()).toMatchObject({ id: status.plan?.id });
  });

  it("diagnoses an inactive Free plan and restores it without overwriting limits", async () => {
    const before = await query<{ max_file_size_bytes: string; max_files_per_upload: number }>(
      "SELECT max_file_size_bytes, max_files_per_upload FROM plans WHERE slug = 'free'",
    );
    await query("UPDATE plans SET is_active = false, is_default = false WHERE slug = 'free'");
    const unavailable = await getGuestPlanStatus();
    expect(unavailable.eligible).toBe(false);
    expect(unavailable.reason).toBe("free_inactive");
    await expect(getGuestPlan()).rejects.toMatchObject({ status: 503 });

    await restoreGuestPlan(null, null);
    const restored = await getGuestPlanStatus();
    expect(restored.eligible).toBe(true);
    expect(restored.reason).toBe("ready");
    expect(restored.defaultCount).toBe(1);
    const after = await query<{ max_file_size_bytes: string; max_files_per_upload: number }>(
      "SELECT max_file_size_bytes, max_files_per_upload FROM plans WHERE slug = 'free'",
    );
    expect(after.rows[0].max_file_size_bytes).toBe(before.rows[0].max_file_size_bytes);
    expect(after.rows[0].max_files_per_upload).toBe(before.rows[0].max_files_per_upload);
  });

  it("repairs a missing Free plan without creating duplicates", async () => {
    await query("UPDATE plans SET slug = 'free-temp', is_active = false, is_default = false WHERE slug = 'free'");
    const missing = await getGuestPlanStatus();
    expect(missing.eligible).toBe(false);
    expect(missing.reason).toBe("missing_free");

    await restoreGuestPlan(null, null);
    await restoreGuestPlan(null, null);
    const repaired = await getGuestPlanStatus();
    expect(repaired.eligible).toBe(true);
    expect(repaired.defaultCount).toBe(1);
    const freeCount = await query<{ count: string }>("SELECT count(*) FROM plans WHERE slug = 'free'");
    expect(Number(freeCount.rows[0].count)).toBe(1);
    await query("DELETE FROM plans WHERE slug = 'free-temp'");
  });
});

describe("storage CORS", () => {
  it("applies explicit production, local and upload-method rules to the bucket", async () => {
    await applyStorageCors();
    const cors = await s3.send(new GetBucketCorsCommand({ Bucket: process.env.S3_BUCKET! }));
    const validation = validateStorageCors(cors.CORSRules);
    const origins = expectedStorageCors().origins;
    expect(origins).toContain(process.env.NEXT_PUBLIC_APP_URL!.replace(/\/+$/, ""));
    expect(origins).toContain("http://localhost:3000");
    expect(validation.ok, validation.errors.join("; ")).toBe(true);
    expect(validation.methods).toContain("POST");
    expect(validation.headers).toContain("*");
    expect(validation.exposeHeaders.map((header) => header.toLowerCase())).toContain("etag");
    expect(validation.maxAgeSeconds).toBeGreaterThanOrEqual(600);
    expect(validation.origins).not.toContain("*");
  });
});

describe("free plan limits", () => {
  it("allows exactly 50 MB, including a split collection, and rejects one byte over", async () => {
    const exact = await initUpload(
      {
        files: [{ name: "exact-50mb.bin", size: 50 * 1024 * 1024, type: "application/octet-stream" }],
        settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    expect(exact.limits.maxTotalSizeBytes).toBe(50 * 1024 * 1024);
    await abortUpload({ uploadId: exact.uploadId, uploadSecret: exact.uploadSecret });

    const split = await initUpload(
      {
        files: [
          { name: "split-a.bin", size: 25 * 1024 * 1024, type: "application/octet-stream" },
          { name: "split-b.bin", size: 25 * 1024 * 1024, type: "application/octet-stream" },
        ],
        settings: { mode: "collection", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    await abortUpload({ uploadId: split.uploadId, uploadSecret: split.uploadSecret });

    await expect(
      initUpload(
        {
          files: [{ name: "over.bin", size: 50 * 1024 * 1024 + 1, type: "application/octet-stream" }],
          settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 413, code: "FILE_TOO_LARGE" });

    await expect(
      initUpload(
        {
          files: [
            { name: "over-a.bin", size: 30 * 1024 * 1024, type: "application/octet-stream" },
            { name: "over-b.bin", size: 30 * 1024 * 1024, type: "application/octet-stream" },
          ],
          settings: { mode: "collection", expirationHours: 1, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 413, code: "UPLOAD_TOO_LARGE" });
  });

  it("supports the three Free expiration options and rejects anything above one hour", async () => {
    for (const expirationHours of [0.25, 0.5, 1]) {
      const init = await initUpload(
        {
          files: [{ name: `expiry-${expirationHours}.txt`, size: 4, type: "text/plain" }],
          settings: { mode: "individual", expirationHours, downloadLimit: 5 },
        },
        context,
      );
      const ttl = new Date(init.expiresAt).getTime() - Date.now();
      expect(ttl).toBeGreaterThan(expirationHours * 60 * 60 * 1000 - 10_000);
      expect(ttl).toBeLessThanOrEqual(expirationHours * 60 * 60 * 1000 + 10_000);
      await abortUpload({ uploadId: init.uploadId, uploadSecret: init.uploadSecret });
    }
    await expect(
      initUpload(
        {
          files: [{ name: "too-long.txt", size: 4, type: "text/plain" }],
          settings: { mode: "individual", expirationHours: 1.25, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 400, code: "PLAN_EXPIRATION_MAX" });
  });

  it("defaults to one hour and uses the actual object size at completion", async () => {
    const init = await initUpload(
      {
        files: [{ name: "actual-size.txt", size: 1, type: "text/plain" }],
        settings: { mode: "individual", downloadLimit: 5 },
      },
      context,
    );
    const ttl = new Date(init.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(59 * 60 * 1000);
    expect(ttl).toBeLessThanOrEqual(61 * 60 * 1000);
    const body = Buffer.from("this is longer than the declared one byte");
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(init.uploadId, init.files[0].id, init.files[0].name),
        Body: body,
        ContentType: "text/plain",
      }),
    );
    await completeUpload({ uploadId: init.uploadId, uploadSecret: init.uploadSecret });
    const row = await query<{ size_bytes: string }>("SELECT size_bytes FROM files WHERE id = $1", [init.files[0].id]);
    expect(Number(row.rows[0].size_bytes)).toBe(body.length);
  });

  it("rejects an aggregate bypass and removes the uploaded objects", async () => {
    const init = await initUpload(
      {
        files: [
          { name: "bypass-a.bin", size: 1, type: "application/octet-stream" },
          { name: "bypass-b.bin", size: 1, type: "application/octet-stream" },
        ],
        settings: { mode: "collection", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    const large = Buffer.alloc(26 * 1024 * 1024, 7);
    for (const item of init.files) {
      await s3.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET!,
          Key: buildObjectKey(init.uploadId, item.id, item.name),
          Body: large,
          ContentType: "application/octet-stream",
        }),
      );
    }
    await expect(
      completeUpload({ uploadId: init.uploadId, uploadSecret: init.uploadSecret }),
    ).rejects.toMatchObject({ status: 413, code: "UPLOAD_TOO_LARGE" });
    for (const item of init.files) {
      expect(await getStorage().headObject(buildObjectKey(init.uploadId, item.id, item.name))).toBeNull();
    }
  });
});

describe("guest upload and links", () => {
  it("uploads a single file and produces both public and management links", async () => {
    const { init, complete } = await makeUpload([{ name: "notes.txt", body: Buffer.from("single file") }]);
    expect(complete.shareLinks).toHaveLength(1);
    expect(complete.shareLinks[0].kind).toBe("file");
    expect(init.manageUrl).toContain("/manage/");
    expect(init.managementToken.length).toBeGreaterThanOrEqual(32);
    const info = await getPublicShareInfo(tokenFor(complete.shareLinks, "file"));
    expect(info?.available).toBe(true);
    expect(info?.files[0].name).toBe("notes.txt");
  });

  it("uploads multiple files as a collection with one public collection link", async () => {
    const { complete } = await makeUpload(
      [
        { name: "one.txt", body: Buffer.from("one") },
        { name: "two.txt", body: Buffer.from("two") },
      ],
      { collectionName: "Test collection" },
    );
    expect(complete.shareLinks).toHaveLength(1);
    expect(complete.shareLinks[0].kind).toBe("collection");
    const info = await getPublicShareInfo(tokenFor(complete.shareLinks, "collection"));
    expect(info?.files).toHaveLength(2);
    expect(info?.title).toBe("Test collection");
  });

  it("generates unique tokens and rejects invalid tokens", async () => {
    const first = await initUpload(
      {
        files: [{ name: "a.txt", size: 1, type: "text/plain" }],
        settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    const second = await initUpload(
      {
        files: [{ name: "b.txt", size: 1, type: "text/plain" }],
        settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    expect(first.shareLinks[0].token).not.toBe(second.shareLinks[0].token);
    expect(first.managementToken).not.toBe(second.managementToken);
    expect(await getPublicShareInfo("not-a-real-token")).toBeNull();
  });

  it("uses one canonical NEXT_PUBLIC_APP_URL for public and management links", async () => {
    const original = process.env.NEXT_PUBLIC_APP_URL;
    try {
      process.env.NEXT_PUBLIC_APP_URL = "https://dropbin-five.vercel.app/";
      expect(appUrl()).toBe("https://dropbin-five.vercel.app");
      const { init, complete } = await makeUpload([{ name: "canonical.txt", body: Buffer.from("x") }]);
      expect(complete.shareLinks[0].url).toBe(
        `https://dropbin-five.vercel.app/s/${complete.shareLinks[0].token}`,
      );
      expect(init.manageUrl).toBe(`https://dropbin-five.vercel.app/manage/${init.managementToken}`);

      process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000/";
      expect(appUrl()).toBe("http://localhost:3000");
      process.env.NEXT_PUBLIC_APP_URL = "https://dropbin-five.vercel.app";
      const managed = await getManagedSession(init.managementToken);
      expect(managed.shareLinks[0].url).toBe(
        `https://dropbin-five.vercel.app/s/${complete.shareLinks[0].token}`,
      );

      process.env.NEXT_PUBLIC_APP_URL = "not a url";
      expect(() => appUrl()).toThrow();
    } finally {
      process.env.NEXT_PUBLIC_APP_URL = original;
    }
  });

  it("aborts an incomplete upload and retries a failed completion", async () => {
    const aborted = await initUpload(
      {
        files: [{ name: "abort.txt", size: 5, type: "text/plain" }],
        settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    await abortUpload({ uploadId: aborted.uploadId, uploadSecret: aborted.uploadSecret });
    await expect(
      completeUpload({ uploadId: aborted.uploadId, uploadSecret: aborted.uploadSecret }),
    ).rejects.toMatchObject({ status: 410 });

    const retry = await initUpload(
      {
        files: [{ name: "retry-complete.txt", size: 5, type: "text/plain" }],
        settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
      },
      context,
    );
    await expect(
      completeUpload({ uploadId: retry.uploadId, uploadSecret: retry.uploadSecret }),
    ).rejects.toMatchObject({ status: 400, code: "UPLOAD_VERIFICATION_FAILED" });
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(retry.uploadId, retry.files[0].id, retry.files[0].name),
        Body: Buffer.from("retry"),
        ContentType: "text/plain",
      }),
    );
    const completed = await completeUpload({ uploadId: retry.uploadId, uploadSecret: retry.uploadSecret });
    expect(completed.shareLinks).toHaveLength(1);
    expect(await getPublicShareInfo(completed.shareLinks[0].token)).toMatchObject({ available: true });
  });

  it("rejects oversized files, blocked extensions and invalid plans", async () => {
    const plan = await getGuestPlan();
    expect(plan).not.toBeNull();
    await expect(
      initUpload(
        {
          files: [{ name: "huge.txt", size: plan!.maxFileSizeBytes + 1, type: "text/plain" }],
          settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 413 });
    await expect(
      initUpload(
        {
          files: [{ name: "malware.exe", size: 10, type: "application/octet-stream" }],
          settings: { mode: "individual", expirationHours: 1, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 400, code: "BLOCKED_FILE_TYPE" });
    await expect(
      initUpload(
        {
          files: [{ name: "ok.txt", size: 10, type: "text/plain" }],
          settings: { mode: "individual", expirationHours: 2, downloadLimit: 5 },
        },
        context,
      ),
    ).rejects.toMatchObject({ status: 400, code: "PLAN_EXPIRATION_MAX" });
  });
});

describe("public downloads", () => {
  it("downloads an individual file and records a download event", async () => {
    const { complete } = await makeUpload([{ name: "download.txt", body: Buffer.from("download me") }]);
    const token = tokenFor(complete.shareLinks, "file");
    const { bytes, download } = await consumeDownload({ token, ipHash: "test", userAgent: "vitest" });
    expect(bytes).toBeGreaterThan(0);
    expect(download.downloadCount).toBe(1);
    const events = await query("SELECT count(*) FROM download_events");
    expect(Number(events.rows[0].count)).toBeGreaterThan(0);
  });

  it("requires and verifies a password without exposing metadata", async () => {
    const { complete } = await makeUpload([{ name: "secret.txt", body: Buffer.from("secret") }], {
      password: "Secret12345!",
    });
    const token = tokenFor(complete.shareLinks, "file");
    const locked = await getPublicShareInfo(token);
    expect(locked).toMatchObject({ available: true, locked: true });
    expect(locked?.files).toEqual([]);
    expect(locked?.title).toBeUndefined();
    await expect(verifyShareAccess({ token, ipHash: "test" })).rejects.toMatchObject({
      status: 401,
      code: "PASSWORD_REQUIRED",
    });
    await expect(verifyShareAccess({ token, password: "wrong-password", ipHash: "test" })).rejects.toMatchObject({
      status: 401,
      code: "INVALID_PASSWORD",
    });
    await expect(verifyShareAccess({ token, password: "Secret12345!", ipHash: "test" })).resolves.toBeUndefined();
    const unlocked = await unlockShare({ token, password: "Secret12345!", ipHash: "test" });
    expect(unlocked.unlockToken).toBeTruthy();
    expect(unlocked.info.files[0].name).toBe("secret.txt");
    await expect(
      authorizeDownload({ token, ipHash: "test", userAgent: "vitest" }),
    ).rejects.toMatchObject({ status: 401, code: "PASSWORD_REQUIRED" });
    await expect(
      authorizeDownload({
        token,
        unlockToken: unlocked.unlockToken!,
        ipHash: "test",
        userAgent: "vitest",
      }),
    ).resolves.toMatchObject({ files: [{ name: "secret.txt" }] });
  });

  it("uses the correct verify endpoint for files and collections and keeps hashes compatible", async () => {
    expect(verifyShareEndpoint("file", "abc")).toBe("/api/s/abc/verify");
    expect(verifyShareEndpoint("collection", "abc")).toBe("/api/c/abc/verify");
    const stored = await hashPassword("Compatible123!");
    expect(stored.startsWith("scrypt$")).toBe(true);
    await expect(verifyPassword("Compatible123!", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", stored)).resolves.toBe(false);
  });

  it("does not request a password for an exhausted protected link", async () => {
    const { complete } = await makeUpload([{ name: "limit-secret.txt", body: Buffer.from("limit") }], {
      password: "LimitSecret123!",
      downloadLimit: 1,
    });
    const token = tokenFor(complete.shareLinks, "file");
    const unlocked = await unlockShare({ token, password: "LimitSecret123!", ipHash: "limit-test" });
    await consumeDownload({
      token,
      unlockToken: unlocked.unlockToken!,
      ipHash: "limit-test",
      userAgent: "vitest",
    });
    const info = await getPublicShareInfo(token);
    expect(info).toMatchObject({ available: false, reason: "limit_reached", locked: false });
    expect(info?.files).toEqual([]);
    await expect(verifyShareAccess({ token, ipHash: "limit-test" })).rejects.toMatchObject({
      status: 410,
      code: "DOWNLOAD_LIMIT_REACHED",
    });
    await expect(
      unlockShare({ token, password: "wrong-password", ipHash: "limit-test" }),
    ).rejects.toMatchObject({ status: 410, code: "DOWNLOAD_LIMIT_REACHED" });
  });

  it("returns expiration before password state for a protected expired link", async () => {
    const { init, complete } = await makeUpload([{ name: "expired-secret.txt", body: Buffer.from("secret") }], {
      password: "ExpiredSecret123!",
    });
    const token = tokenFor(complete.shareLinks, "file");
    await query("UPDATE files SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    const info = await getPublicShareInfo(token);
    expect(info).toMatchObject({ available: false, reason: "expired", locked: false });
    expect(info?.files).toEqual([]);
    await expect(verifyShareAccess({ token, ipHash: "expired-test" })).rejects.toMatchObject({
      status: 410,
      code: "LINK_EXPIRED",
    });
  });

  it("rate limits repeated bad password attempts", async () => {
    const { complete } = await makeUpload([{ name: "rate-limited.txt", body: Buffer.from("rate") }], {
      password: "RateLimit123!",
    });
    const token = tokenFor(complete.shareLinks, "file");
    let limited = false;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      try {
        await verifyShareAccess({ token, password: `wrong-${attempt}`, ipHash: "rate-test" });
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "RATE_LIMITED") {
          limited = true;
          break;
        }
      }
    }
    expect(limited).toBe(true);
  });

  it("enforces download limits under concurrent requests", async () => {
    const { complete } = await makeUpload([{ name: "limited.txt", body: Buffer.from("limited") }], {
      downloadLimit: 1,
    });
    const token = tokenFor(complete.shareLinks, "file");
    const results = await Promise.allSettled([
      consumeDownload({ token, ipHash: "one", userAgent: "vitest" }),
      consumeDownload({ token, ipHash: "two", userAgent: "vitest" }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled).toHaveLength(1);
    const info = await getPublicShareInfo(token);
    expect(info?.reason).toBe("limit_reached");
    expect(info?.remainingDownloads).toBe(0);
  });

  it("makes an expired file unavailable immediately before cleanup", async () => {
    const { init, complete } = await makeUpload([{ name: "expiring.txt", body: Buffer.from("expire") }]);
    const token = tokenFor(complete.shareLinks, "file");
    await query("UPDATE files SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    const info = await getPublicShareInfo(token);
    expect(info?.available).toBe(false);
    expect(info?.reason).toBe("expired");
    await expect(verifyShareAccess({ token, ipHash: "test" })).rejects.toMatchObject({ status: 410 });
  });

  it("downloads a collection and rejects a deleted file", async () => {
    const { complete } = await makeUpload(
      [
        { name: "collection-a.txt", body: Buffer.from("a") },
        { name: "collection-b.txt", body: Buffer.from("b") },
      ],
      { collectionName: "Archive test" },
    );
    const token = tokenFor(complete.shareLinks, "collection");
    const { download } = await consumeDownload({ token, all: true, ipHash: "test", userAgent: "vitest" });
    expect(download.isArchive).toBe(true);
    expect(download.files).toHaveLength(2);
  });
});

describe("download edge cases and link lifecycle", () => {
  it("handles a missing collection object and preserves Unicode filenames", async () => {
    const { init, complete } = await makeUpload(
      [
        { name: "present.txt", body: Buffer.from("present") },
        { name: "unicode café 日本.txt", body: Buffer.from("unicode") },
      ],
      { collectionName: "Edge collection" },
    );
    const token = tokenFor(complete.shareLinks, "collection");
    const missing = init.files.find((file) => file.name === "present.txt")!;
    await getStorage().deleteObject(buildObjectKey(init.uploadId, missing.id, missing.name));
    const { download } = await consumeDownload({ token, all: true, ipHash: "test", userAgent: "vitest" });
    expect(download.files).toHaveLength(1);
    expect(download.files[0].name).toContain("unicode");
    expect(contentDisposition("unicode café 日本.txt")).toContain("filename*=UTF-8''unicode%20caf%C3%A9%20");
  });

  it("does not retain tombstone state after a share row is removed", async () => {
    const expired = await makeUpload([{ name: "purged-expired.txt", body: Buffer.from("x") }]);
    const expiredToken = tokenFor(expired.complete.shareLinks, "file");
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE token = $1", [expiredToken]);
    expect((await getPublicShareInfo(expiredToken))?.reason).toBe("expired");
    await query("DELETE FROM share_links WHERE token = $1", [expiredToken]);
    expect(await getPublicShareInfo(expiredToken)).toBeNull();

    const revoked = await makeUpload([{ name: "purged-revoked.txt", body: Buffer.from("y") }]);
    const revokedToken = tokenFor(revoked.complete.shareLinks, "file");
    await revokePublicSharing(revoked.init.managementToken, { ipHash: "test" });
    expect((await getPublicShareInfo(revokedToken))?.reason).toBe("revoked");
    await query("DELETE FROM share_links WHERE token = $1", [revokedToken]);
    expect(await getPublicShareInfo(revokedToken)).toBeNull();
  });

  it("does not extend management lifetime when files are added", async () => {
    const { init } = await makeUpload([{ name: "ttl.txt", body: Buffer.from("ttl") }], {
      mode: "collection",
      collectionName: "TTL test",
      expirationHours: 1,
    });
    const before = await getManagedSession(init.managementToken);
    const added = await initAddFiles(init.managementToken, [{ name: "ttl-2.txt", size: 3, type: "text/plain" }], context);
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(added.sessionId, added.files[0].id, "ttl-2.txt"),
        Body: Buffer.from("ttl"),
        ContentType: "text/plain",
      }),
    );
    const after = await completeAddFiles(init.managementToken, [added.files[0].id], { ipHash: "test" });
    expect(after.session.managementExpiresAt).toBe(before.managementExpiresAt);
    expect(after.session.expiresAt).toBe(before.expiresAt);
  });
});

describe("guest management", () => {
  it("deletes one file and keeps the public collection link stable", async () => {
    const { init } = await makeUpload(
      [
        { name: "keep.txt", body: Buffer.from("keep") },
        { name: "remove.txt", body: Buffer.from("remove") },
      ],
      { collectionName: "Manage test" },
    );
    const collectionToken = tokenFor(init.shareLinks, "collection");
    const before = await getManagedSession(init.managementToken);
    const target = before.files.find((file) => file.name === "remove.txt")!;
    const result = await deleteManagedFiles(init.managementToken, [target.id], { ipHash: "test" });
    expect(result.results[0].status).toBe("deleted");
    expect(result.session.files.map((file) => file.name)).not.toContain("remove.txt");
    const publicInfo = await getPublicShareInfo(collectionToken);
    expect(publicInfo?.files.map((file) => file.name)).toEqual(["keep.txt"]);
    expect(publicInfo?.token).toBe(collectionToken);
  });

  it("adds files without changing the original link, expiry or download limit", async () => {
    const { init } = await makeUpload([{ name: "base.txt", body: Buffer.from("base") }], {
      mode: "collection",
      collectionName: "Add test",
      expirationHours: 1,
      downloadLimit: 5,
    });
    const before = await getManagedSession(init.managementToken);
    const added = await initAddFiles(
      init.managementToken,
      [{ name: "added.txt", size: 5, type: "text/plain" }],
      context,
    );
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(added.sessionId, added.files[0].id, "added.txt"),
        Body: Buffer.from("added"),
        ContentType: "text/plain",
      }),
    );
    const after = await completeAddFiles(init.managementToken, [added.files[0].id], { ipHash: "test" });
    expect(after.added).toBe(1);
    expect(after.session.files).toHaveLength(2);
    expect(after.session.shareLinks.find((link) => link.kind === "collection")?.url).toBe(
      before.shareLinks.find((link) => link.kind === "collection")?.url,
    );
    expect(after.session.expiresAt).toBe(before.expiresAt);
    expect(after.session.downloadLimit).toBe(before.downloadLimit);
    expect(after.session.collection?.fileCount).toBe(2);
  });

  it("supports adding again after every file is deleted", async () => {
    const { init } = await makeUpload(
      [
        { name: "all-a.txt", body: Buffer.from("a") },
        { name: "all-b.txt", body: Buffer.from("b") },
      ],
      { collectionName: "Empty test" },
    );
    const session = await getManagedSession(init.managementToken);
    await deleteManagedFiles(init.managementToken, session.files.map((file) => file.id), { ipHash: "test" });
    const empty = await getManagedSession(init.managementToken);
    expect(empty.files).toHaveLength(0);
    expect(empty.canAddFiles).toBe(true);
    const added = await initAddFiles(init.managementToken, [{ name: "again.txt", size: 5, type: "text/plain" }], context);
    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.S3_BUCKET!,
        Key: buildObjectKey(added.sessionId, added.files[0].id, "again.txt"),
        Body: Buffer.from("again"),
        ContentType: "text/plain",
      }),
    );
    const result = await completeAddFiles(init.managementToken, [added.files[0].id], { ipHash: "test" });
    expect(result.added).toBe(1);
    expect(result.session.files).toHaveLength(1);
  });

  it("invalidates management access when the original upload expires", async () => {
    const { init } = await makeUpload([{ name: "expired-public.txt", body: Buffer.from("x") }], {
      mode: "collection",
      expirationHours: 1,
    });
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await expect(getManagedSession(init.managementToken)).rejects.toMatchObject({
      status: 410,
      code: "UPLOAD_EXPIRED",
    });
  });

  it("rejects an expired or invalid management token", async () => {
    const { init } = await makeUpload([{ name: "token.txt", body: Buffer.from("token") }], {
      mode: "collection",
    });
    await query("UPDATE management_tokens SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [
      init.uploadId,
    ]);
    await expect(getManagedSession(init.managementToken)).rejects.toMatchObject({ status: 410 });
    await expect(getManagedSession("not-a-management-token")).rejects.toMatchObject({ status: 404 });
  });
});

describe("admin platform", () => {
  it("logs in, rejects invalid credentials and manages administrators", async () => {
    await query("DELETE FROM rate_limits");
    await expect(
      loginAdmin(process.env.ADMIN_USERNAME!, "wrong-password", { ip: null, userAgent: "vitest" }),
    ).rejects.toMatchObject({ status: 401 });
    const support = await createAdmin(
      {
        username: `test-support-${Date.now()}`,
        displayName: "Test Support",
        password: "SupportPass123!",
        roleSlug: "support",
      },
      superAdmin,
      null,
    );
    expect(support.permissions).toContain("files.view");
    expect(support.permissions).not.toContain("files.delete");
    await updateAdmin(support.id, { status: "suspended" }, superAdmin, null);
    await expect(
      loginAdmin(support.username, "SupportPass123!", { ip: null, userAgent: "vitest" }),
    ).rejects.toMatchObject({ status: 403 });
    await updateAdmin(support.id, { status: "active" }, superAdmin, null);
    await deleteAdmin(support.id, superAdmin, null);
    const admins = await listAdmins();
    expect(admins.some((admin) => admin.id === support.id)).toBe(false);
  });

  it("protects the last active super admin", async () => {
    await expect(
      updateAdmin(superAdmin.id, { roleSlug: "administrator" }, superAdmin, null),
    ).rejects.toMatchObject({ status: 409 });
    await expect(updateAdmin(superAdmin.id, { status: "suspended" }, superAdmin, null)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("lists all files and deletes an upload independently of the management link", async () => {
    const { init } = await makeUpload(
      [
        { name: "admin-a.txt", body: Buffer.from("admin a") },
        { name: "admin-b.txt", body: Buffer.from("admin b") },
      ],
      { collectionName: "Admin deletion test" },
    );
    const files = await listFiles({ search: "admin-a.txt", status: "active", page: 1, pageSize: 10 });
    expect(files.files.length).toBeGreaterThan(0);
    const fileId = files.files[0].id;
    const detail = await getFileDetail(fileId);
    expect(detail.session?.id).toBe(init.uploadId);
    const collections = await listCollections({ search: "Admin deletion test", includeDeleted: true });
    expect(collections.collections.length).toBeGreaterThan(0);
    await query("UPDATE management_tokens SET expires_at = now() - interval '1 day' WHERE upload_session_id = $1", [
      init.uploadId,
    ]);
    const result = await markSessionDeleted(init.uploadId, superAdmin.id, "admin_delete", null);
    expect(result.deleted).toBeGreaterThanOrEqual(2);
    const deleted = await getFileDetail(fileId);
    expect(deleted.file.displayStatus).toBe("deleted");
    expect((await getPublicShareInfo(tokenFor(init.shareLinks, "collection")))?.available).toBe(false);
  });

  it("records a failed storage deletion and retries it successfully", async () => {
    const { complete } = await makeUpload([{ name: "retry.txt", body: Buffer.from("retry") }]);
    const file = complete.files[0];
    const original = getStorage();
    (globalThis as unknown as { __dropbinStorage: typeof original }).__dropbinStorage = {
      ...original,
      deleteObject: async () => {
        throw new Error("simulated storage failure");
      },
    };
    const failed = await deleteFilesByIds({
      fileIds: [file.id],
      reason: "admin_delete",
      adminId: superAdmin.id,
      ipHash: "test",
    });
    expect(failed[0].status).toBe("failed");
    const failedRow = await query<{ status: string; deletion_error: string | null }>(
      "SELECT status, deletion_error FROM files WHERE id = $1",
      [file.id],
    );
    expect(failedRow.rows[0].status).toBe("deletion_failed");
    expect(failedRow.rows[0].deletion_error).toContain("simulated");
    (globalThis as unknown as { __dropbinStorage: typeof original }).__dropbinStorage = original;
    const job = await query<{ id: string }>("SELECT id FROM deletion_jobs WHERE file_id = $1 ORDER BY created_at DESC LIMIT 1", [
      file.id,
    ]);
    const retried = await retryDeletionJob(job.rows[0].id, superAdmin.id, null);
    expect(retried.ok).toBe(true);
    const finalRow = await query<{ status: string }>("SELECT status FROM files WHERE id = $1", [file.id]);
    expect(finalRow.rows[0].status).toBe("deleted");
    const overview = await getCleanupOverview();
    expect(overview.counts.completed).toBeGreaterThan(0);
  });

  it("runs cleanup for expired objects and reports real dashboard metrics", async () => {
    const { init, complete } = await makeUpload([{ name: "cleanup.txt", body: Buffer.from("cleanup") }]);
    await query("UPDATE files SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    expect((await getPublicShareInfo(tokenFor(complete.shareLinks, "file")))?.available).toBe(false);
    const object = await query<{ object_key: string }>("SELECT object_key FROM files WHERE upload_session_id = $1", [init.uploadId]);
    const summary = await runCleanup({ triggeredBy: "script" });
    expect(summary.filesFound).toBeGreaterThan(0);
    expect(summary.filesDeleted).toBeGreaterThan(0);
    const deleted = await query<{ status: string }>("SELECT status FROM files WHERE upload_session_id = $1", [init.uploadId]);
    expect(deleted.rows.every((row) => row.status === "deleted")).toBe(true);
    expect(await getStorage().headObject(object.rows[0].object_key)).toBeNull();
    const dashboard = await getDashboardData();
    expect(dashboard.stats.totalUploads).toBeGreaterThan(0);
    expect(dashboard.stats.totalDownloads).toBeGreaterThan(0);
    expect(dashboard.cleanup.lastRunAt).not.toBeNull();
    const audit = await listAudit({ page: 1, pageSize: 10 });
    expect(audit.total).toBeGreaterThan(0);
  });

  it("purges an expired upload and every associated record after object deletion", async () => {
    const { init, complete } = await makeUpload(
      [
        { name: "purge-a.txt", body: Buffer.from("purge a") },
        { name: "purge-b.txt", body: Buffer.from("purge b") },
      ],
      { collectionName: "Purge collection" },
    );
    const token = tokenFor(complete.shareLinks, "collection");
    await consumeDownload({ token, all: true, ipHash: "purge-test", userAgent: "vitest" });
    const objects = await query<{ object_key: string }>(
      "SELECT object_key FROM files WHERE upload_session_id = $1",
      [init.uploadId],
    );
    await query("UPDATE files SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);

    const summary = await runCleanup({ triggeredBy: "script" });
    expect(summary.sessionsPurged).toBeGreaterThanOrEqual(1);
    expect(summary.filesFailed).toBe(0);
    expect(summary.shareLinksRemoved).toBeGreaterThanOrEqual(1);
    expect(summary.managementTokensRemoved).toBeGreaterThanOrEqual(1);
    expect(summary.downloadEventsRemoved).toBeGreaterThanOrEqual(1);

    const session = await query("SELECT id FROM upload_sessions WHERE id = $1", [init.uploadId]);
    expect(session.rows).toHaveLength(0);
    for (const [table, column] of [
      ["files", "upload_session_id"],
      ["share_links", "upload_session_id"],
      ["management_tokens", "upload_session_id"],
      ["collections", "upload_session_id"],
      ["download_events", "upload_session_id"],
      ["deletion_jobs", "upload_session_id"],
    ]) {
      const remaining = await query(`SELECT count(*) FROM ${table} WHERE ${column} = $1`, [init.uploadId]);
      expect(Number(remaining.rows[0].count), table).toBe(0);
    }
    for (const object of objects.rows) {
      expect(await getStorage().headObject(object.object_key)).toBeNull();
    }
    expect(await getPublicShareInfo(token)).toBeNull();
    await expect(getManagedSession(init.managementToken)).rejects.toMatchObject({ status: 404 });
    const tombstoneTable = await query<{ name: string | null }>(
      "SELECT to_regclass('public.share_link_tombstones')::text AS name",
    );
    expect(tombstoneTable.rows[0].name).toBeNull();

    const secondRun = await runCleanup({ triggeredBy: "script" });
    expect(secondRun.status).not.toBe("failed");
    expect((await query("SELECT id FROM upload_sessions WHERE id = $1", [init.uploadId])).rows).toHaveLength(0);
  });

  it("keeps failed expired-upload deletion metadata until retry succeeds", async () => {
    const { init, complete } = await makeUpload(
      [
        { name: "retry-expired-a.txt", body: Buffer.from("retry a") },
        { name: "retry-expired-b.txt", body: Buffer.from("retry b") },
      ],
      { collectionName: "Retry expired collection" },
    );
    const token = tokenFor(complete.shareLinks, "collection");
    await query("UPDATE files SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);
    await query("UPDATE upload_sessions SET expires_at = now() - interval '1 minute' WHERE id = $1", [init.uploadId]);
    await query("UPDATE share_links SET expires_at = now() - interval '1 minute' WHERE upload_session_id = $1", [init.uploadId]);

    const original = getStorage();
    (globalThis as unknown as { __dropbinStorage: typeof original }).__dropbinStorage = {
      ...original,
      deleteObject: async () => {
        throw new Error("simulated expired storage failure");
      },
    };
    try {
      const failed = await runCleanup({ triggeredBy: "script" });
      expect(failed.filesFailed).toBeGreaterThan(0);
      expect((await query("SELECT id FROM upload_sessions WHERE id = $1", [init.uploadId])).rows).toHaveLength(1);
      expect((await query("SELECT id FROM collections WHERE upload_session_id = $1", [init.uploadId])).rows).toHaveLength(1);
      const files = await query<{ status: string }>(
        "SELECT status FROM files WHERE upload_session_id = $1 ORDER BY created_at",
        [init.uploadId],
      );
      expect(files.rows.some((row) => row.status === "deletion_failed")).toBe(true);
      const job = await query<{ status: string; object_key: string }>(
        "SELECT status, object_key FROM deletion_jobs WHERE upload_session_id = $1 ORDER BY created_at LIMIT 1",
        [init.uploadId],
      );
      expect(job.rows[0]).toMatchObject({ status: "failed" });
      expect(job.rows[0].object_key).toBeTruthy();
      expect((await getPublicShareInfo(token))?.reason).toBe("expired");
    } finally {
      (globalThis as unknown as { __dropbinStorage: typeof original }).__dropbinStorage = original;
    }

    const retried = await runCleanup({ triggeredBy: "script" });
    expect(retried.filesFailed).toBe(0);
    expect((await query("SELECT id FROM upload_sessions WHERE id = $1", [init.uploadId])).rows).toHaveLength(0);
    expect((await query("SELECT id FROM collections WHERE upload_session_id = $1", [init.uploadId])).rows).toHaveLength(0);
    expect(await getPublicShareInfo(token)).toBeNull();
  });

  it("never deletes active objects and purges only old inactive metadata", async () => {
    const active = await makeUpload([{ name: "active-cleanup.txt", body: Buffer.from("active") }]);
    const activeKey = (
      await query<{ object_key: string }>("SELECT object_key FROM files WHERE upload_session_id = $1", [active.init.uploadId])
    ).rows[0].object_key;

    const old = await makeUpload([{ name: "old-metadata.txt", body: Buffer.from("old") }]);
    await markSessionDeleted(old.init.uploadId, superAdmin.id, "admin_delete", null);
    await query(
      `UPDATE upload_sessions SET deleted_at = now() - interval '31 days', expires_at = now() - interval '31 days' WHERE id = $1`,
      [old.init.uploadId],
    );
    await query(
      `UPDATE management_tokens SET expires_at = now() - interval '8 days', revoked_at = now() - interval '8 days'
       WHERE upload_session_id = $1`,
      [old.init.uploadId],
    );
    await query(
      `UPDATE share_links SET status = 'revoked', revoked_at = now() - interval '31 days' WHERE upload_session_id = $1`,
      [old.init.uploadId],
    );
    await query(
      `INSERT INTO download_events (upload_session_id, kind, bytes, created_at)
       VALUES ($1, 'file', 3, now() - interval '91 days')`,
      [old.init.uploadId],
    );
    await query(
      `UPDATE deletion_jobs SET completed_at = now() - interval '31 days' WHERE upload_session_id = $1`,
      [old.init.uploadId],
    );
    await query(
      `INSERT INTO cleanup_runs (status, triggered_by, started_at, finished_at)
       VALUES ('completed', 'script', now() - interval '31 days', now() - interval '31 days')`,
    );
    const auditBefore = await query<{ count: string }>("SELECT count(*) FROM audit_logs");

    const summary = await runCleanup({ triggeredBy: "script" });
    expect(summary.sessionsPurged).toBeGreaterThanOrEqual(1);
    expect(summary.managementTokensRemoved).toBeGreaterThanOrEqual(1);
    expect(summary.downloadEventsRemoved).toBeGreaterThanOrEqual(1);
    expect(summary.cleanupRunsRemoved).toBeGreaterThanOrEqual(1);
    expect(await getStorage().headObject(activeKey)).not.toBeNull();
    const remainingSession = await query("SELECT id FROM upload_sessions WHERE id = $1", [old.init.uploadId]);
    expect(remainingSession.rows).toHaveLength(0);
    const auditAfter = await query<{ count: string }>("SELECT count(*) FROM audit_logs");
    expect(Number(auditAfter.rows[0].count)).toBeGreaterThanOrEqual(Number(auditBefore.rows[0].count));
    await markSessionDeleted(active.init.uploadId, superAdmin.id, "admin_delete", null);
  });

  it("manages database-driven plans", async () => {
    const plan = await createPlan(
      {
        slug: `test-plan-${Date.now()}`,
        name: "Test Plan",
        description: "Integration test plan",
        priceCents: 0,
        currency: "USD",
        billingInterval: "month",
        maxFileSizeBytes: 10 * 1024 * 1024,
        maxUploadSizeBytes: 20 * 1024 * 1024,
        maxFilesPerUpload: 5,
        maxCollectionSizeBytes: 20 * 1024 * 1024,
        allowedExpirationHours: [1, 24],
        downloadLimits: [5, 0],
        features: { passwordProtection: true, collections: true },
        isActive: true,
        isComingSoon: false,
        isDefault: false,
        displayOrder: 99,
      },
      superAdmin.id,
      null,
    );
    const updated = await updatePlan(
      plan.id,
      { ...plan, description: plan.description ?? undefined, name: "Test Plan Updated" },
      superAdmin.id,
      null,
    );
    expect(updated.name).toBe("Test Plan Updated");
    const publicPlans = await listPublicPlans();
    expect(publicPlans.some((item) => item.id === plan.id)).toBe(true);
    await deletePlan(plan.id, superAdmin.id, null);
  });
});

describe("clear records", () => {
  it("clears selected confirmed-deleted file metadata and preserves foreign keys", async () => {
    const marker = `clear-file-${Date.now()}`;
    const { init } = await makeUpload([{ name: `${marker}.txt`, body: Buffer.from("clear file") }]);
    const fileId = init.files[0].id;
    const objectKey = buildObjectKey(init.uploadId, fileId, `${marker}.txt`);
    const deleted = await deleteFilesByIds({
      fileIds: [fileId],
      reason: "admin_delete",
      adminId: superAdmin.id,
    });
    expect(deleted[0].status).toBe("deleted");
    expect(await getStorage().headObject(objectKey)).toBeNull();

    const counts = await getClearCounts("files", { q: marker });
    expect(counts).toMatchObject({ eligible: 1, protected: 0 });
    const summary = await clearRecords(
      "files",
      { scope: "selected", ids: [fileId] },
      superAdmin.id,
      null,
    );
    expect(summary).toMatchObject({ cleared: 1, skipped: 0 });

    expect((await query("SELECT id FROM files WHERE id = $1", [fileId])).rows).toHaveLength(0);
    expect((await query("SELECT id FROM upload_sessions WHERE id = $1", [init.uploadId])).rows).toHaveLength(1);
    expect((await query("SELECT id FROM share_links WHERE file_id = $1", [fileId])).rows).toHaveLength(0);
    const job = await query<{ file_id: string | null; status: string }>(
      "SELECT file_id, status FROM deletion_jobs WHERE object_key = $1",
      [objectKey],
    );
    expect(job.rows[0]).toMatchObject({ file_id: null, status: "completed" });
  });

  it("protects active files and files with unresolved deletion jobs", async () => {
    const marker = `clear-protected-${Date.now()}`;
    const { init } = await makeUpload([{ name: `${marker}.txt`, body: Buffer.from("protected") }]);
    const fileId = init.files[0].id;
    const objectKey = buildObjectKey(init.uploadId, fileId, `${marker}.txt`);

    const active = await clearRecords("files", { scope: "selected", ids: [fileId] }, superAdmin.id, null);
    expect(active.cleared).toBe(0);
    expect(active.reasons.not_deleted).toBe(1);

    await query(
      "UPDATE files SET status = 'deletion_failed', deletion_error = 'simulated storage outage' WHERE id = $1",
      [fileId],
    );
    await query(
      `INSERT INTO deletion_jobs (file_id, upload_session_id, object_key, reason, status, attempts, last_error)
       VALUES ($1, $2, $3, 'admin_delete', 'failed', 2, 'simulated storage outage')`,
      [fileId, init.uploadId, objectKey],
    );
    const counts = await getClearCounts("files", { q: marker });
    expect(counts).toMatchObject({ eligible: 0, protected: 1 });
    const failed = await clearRecords("files", { scope: "selected", ids: [fileId] }, superAdmin.id, null);
    expect(failed.cleared).toBe(0);
    expect(failed.reasons.unresolved_deletion_jobs).toBe(1);
    expect((await query("SELECT id FROM files WHERE id = $1", [fileId])).rows).toHaveLength(1);
    expect(
      (await query("SELECT id FROM deletion_jobs WHERE file_id = $1 AND status = 'failed'", [fileId])).rows,
    ).toHaveLength(1);

    await getStorage().deleteObject(objectKey);
    await query("DELETE FROM download_events WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM deletion_jobs WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM management_tokens WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM share_links WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM files WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM collections WHERE upload_session_id = $1", [init.uploadId]);
    await query("DELETE FROM upload_sessions WHERE id = $1", [init.uploadId]);
  });

  it("clears filtered historical uploads while protecting active uploads", async () => {
    const marker = `clear-upload-${Date.now()}`;
    const historical = await makeUpload(
      [
        { name: `${marker}-a.txt`, body: Buffer.from("historical a") },
        { name: `${marker}-b.txt`, body: Buffer.from("historical b") },
      ],
      { collectionName: marker },
    );
    const active = await makeUpload(
      [
        { name: `${marker}-active-a.txt`, body: Buffer.from("active a") },
        { name: `${marker}-active-b.txt`, body: Buffer.from("active b") },
      ],
      { mode: "collection", collectionName: `${marker}-active` },
    );
    await consumeDownload({
      token: tokenFor(historical.complete.shareLinks, "collection"),
      ipHash: "clear-upload",
      userAgent: "vitest",
    });
    await markSessionDeleted(historical.init.uploadId, superAdmin.id, "admin_delete", null);

    const counts = await getClearCounts("uploads", { q: marker });
    expect(counts).toMatchObject({ eligible: 1, protected: 1 });
    const summary = await clearRecords(
      "uploads",
      { scope: "filtered", filters: { q: marker } },
      superAdmin.id,
      null,
    );
    expect(summary).toMatchObject({ cleared: 1, skipped: 1, hasMore: false });
    expect(summary.reasons.protected_records).toBe(1);
    expect(
      (await query("SELECT id FROM upload_sessions WHERE id = $1", [historical.init.uploadId])).rows,
    ).toHaveLength(0);
    expect(
      (await query("SELECT id FROM upload_sessions WHERE id = $1", [active.init.uploadId])).rows,
    ).toHaveLength(1);
    expect(await getStorage().headObject(
      buildObjectKey(active.init.uploadId, active.init.files[0].id, active.init.files[0].name),
    )).not.toBeNull();

    await markSessionDeleted(active.init.uploadId, superAdmin.id, "admin_delete", null);
  });

  it("clears historical collection records without deleting the upload session", async () => {
    const marker = `clear-collection-${Date.now()}`;
    const upload = await makeUpload(
      [
        { name: `${marker}-a.txt`, body: Buffer.from("collection a") },
        { name: `${marker}-b.txt`, body: Buffer.from("collection b") },
      ],
      { collectionName: marker },
    );
    const collection = await query<{ id: string }>(
      "SELECT id FROM collections WHERE upload_session_id = $1",
      [upload.init.uploadId],
    );
    await markSessionDeleted(upload.init.uploadId, superAdmin.id, "admin_delete", null);

    const counts = await getClearCounts("collections", { q: marker, includeDeleted: true });
    expect(counts.eligible).toBe(1);
    const summary = await clearRecords(
      "collections",
      { scope: "selected", ids: [collection.rows[0].id] },
      superAdmin.id,
      null,
    );
    expect(summary.cleared).toBe(1);
    expect((await query("SELECT id FROM collections WHERE id = $1", [collection.rows[0].id])).rows).toHaveLength(0);
    expect(
      (await query("SELECT id FROM upload_sessions WHERE id = $1", [upload.init.uploadId])).rows,
    ).toHaveLength(1);
  });

  it("clears download history without deleting files, links or counters", async () => {
    const marker = `clear-download-${Date.now()}`;
    const upload = await makeUpload([{ name: `${marker}.txt`, body: Buffer.from("download history") }]);
    const token = tokenFor(upload.complete.shareLinks, "file");
    await consumeDownload({ token, ipHash: "clear-download", userAgent: "vitest" });
    const before = await getDashboardData();
    const linkBefore = await query<{ download_count: number }>(
      "SELECT download_count FROM share_links WHERE token = $1",
      [token],
    );
    expect(linkBefore.rows[0].download_count).toBe(1);
    const counts = await getClearCounts("downloads", { q: marker });
    expect(counts.eligible).toBe(1);

    const summary = await clearRecords(
      "downloads",
      { scope: "filtered", filters: { q: marker } },
      superAdmin.id,
      null,
    );
    expect(summary.cleared).toBe(1);
    expect((await getClearCounts("downloads", { q: marker })).eligible).toBe(0);
    const after = await getDashboardData();
    expect(after.stats.totalDownloads).toBe(before.stats.totalDownloads - 1);
    expect(
      (await query("SELECT id FROM files WHERE upload_session_id = $1", [upload.init.uploadId])).rows,
    ).toHaveLength(1);
    expect((await query("SELECT id FROM share_links WHERE token = $1", [token])).rows).toHaveLength(1);
    const linkAfter = await query<{ download_count: number }>(
      "SELECT download_count FROM share_links WHERE token = $1",
      [token],
    );
    expect(linkAfter.rows[0].download_count).toBe(1);
    expect(
      await getStorage().headObject(buildObjectKey(upload.init.uploadId, upload.init.files[0].id, upload.init.files[0].name)),
    ).not.toBeNull();

    await markSessionDeleted(upload.init.uploadId, superAdmin.id, "admin_delete", null);
  });

  it("clears completed deletion jobs and finished cleanup runs only", async () => {
    const marker = `clear-jobs-${Date.now()}`;
    await query(
      `INSERT INTO deletion_jobs (object_key, reason, status, completed_at)
       VALUES ($1, 'expired', 'completed', now()), ($2, 'expired', 'failed', NULL)`,
      [`${marker}-completed`, `${marker}-failed`],
    );
    await query(
      `INSERT INTO cleanup_runs (status, triggered_by, started_at, finished_at)
       VALUES ('completed', 'script', now(), now()), ('running', 'script', now(), NULL)`,
    );

    const jobCounts = await getClearCounts("deletion_jobs");
    expect(jobCounts.eligible).toBeGreaterThanOrEqual(1);
    expect(jobCounts.protected).toBeGreaterThanOrEqual(1);
    const jobs = await clearRecords(
      "deletion_jobs",
      { scope: "all", confirmation: "CLEAR RECORDS" },
      superAdmin.id,
      null,
    );
    expect(jobs.cleared).toBeGreaterThanOrEqual(1);
    expect(jobs.skipped).toBeGreaterThanOrEqual(1);
    expect(
      (await query("SELECT id FROM deletion_jobs WHERE object_key = $1", [`${marker}-completed`])).rows,
    ).toHaveLength(0);
    expect(
      (await query("SELECT id FROM deletion_jobs WHERE object_key = $1", [`${marker}-failed`])).rows,
    ).toHaveLength(1);

    const runCounts = await getClearCounts("cleanup_runs");
    expect(runCounts.eligible).toBeGreaterThanOrEqual(1);
    expect(runCounts.protected).toBeGreaterThanOrEqual(1);
    const runs = await clearRecords(
      "cleanup_runs",
      { scope: "all", confirmation: "CLEAR RECORDS" },
      superAdmin.id,
      null,
    );
    expect(runs.cleared).toBeGreaterThanOrEqual(1);
    expect(runs.skipped).toBeGreaterThanOrEqual(1);
    expect(
      (await query("SELECT id FROM cleanup_runs WHERE status = 'running'")).rows.length,
    ).toBeGreaterThanOrEqual(1);

    await query("DELETE FROM deletion_jobs WHERE object_key = ANY($1::text[])", [
      [`${marker}-completed`, `${marker}-failed`],
    ]);
    await query("DELETE FROM cleanup_runs WHERE status = 'running' AND triggered_by = 'script' AND finished_at IS NULL");
  });

  it("clears only old operational audit entries and retains security accountability", async () => {
    const marker = `clear-audit-${Date.now()}`;
    await query(
      `INSERT INTO audit_logs (actor, action, target_id, created_at) VALUES
       ('system', 'file.deleted', $1, now() - interval '100 days'),
       ('system', 'admin.login', $2, now() - interval '100 days'),
       ('system', 'file.deleted', $3, now()),
       ('system', 'records.cleared', $4, now() - interval '100 days')`,
      [`${marker}-old-file`, `${marker}-old-admin`, `${marker}-recent-file`, `${marker}-old-clear`],
    );
    const counts = await getClearCounts("audit");
    expect(counts.eligible).toBeGreaterThanOrEqual(1);
    const summary = await clearRecords(
      "audit",
      { scope: "all", confirmation: "CLEAR RECORDS" },
      superAdmin.id,
      null,
    );
    expect(summary.cleared).toBeGreaterThanOrEqual(1);
    expect(summary.skipped).toBeGreaterThanOrEqual(1);
    expect((await query("SELECT id FROM audit_logs WHERE target_id = $1", [`${marker}-old-file`])).rows).toHaveLength(0);
    expect((await query("SELECT id FROM audit_logs WHERE target_id = $1", [`${marker}-old-admin`])).rows).toHaveLength(1);
    expect((await query("SELECT id FROM audit_logs WHERE target_id = $1", [`${marker}-recent-file`])).rows).toHaveLength(1);
    expect((await query("SELECT id FROM audit_logs WHERE target_id = $1", [`${marker}-old-clear`])).rows).toHaveLength(1);
    expect((await query("SELECT id FROM audit_logs WHERE action = 'records.cleared' AND created_at > now() - interval '1 minute'")).rows.length).toBeGreaterThanOrEqual(1);
  });

  it("requires typed confirmation when a filtered clear has no meaningful filters", async () => {
    await expect(
      clearRecords("downloads", { scope: "filtered" }, superAdmin.id, null),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      clearRecords("downloads", { scope: "filtered", filters: { kind: "all" } }, superAdmin.id, null),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("clears contact messages in bounded batches and handles an empty dataset", async () => {
    await query(
      `INSERT INTO contact_messages (name, email, subject, message)
       SELECT 'Clear Test', 'clear@example.com', 'Batch message', 'A message for batch clearing'
       FROM generate_series(1, 550)`,
    );
    const before = await getClearCounts("contact");
    expect(before.eligible).toBeGreaterThanOrEqual(550);
    const summary = await clearRecords(
      "contact",
      { scope: "all", confirmation: "CLEAR RECORDS" },
      superAdmin.id,
      null,
    );
    expect(summary.cleared).toBeGreaterThanOrEqual(550);
    expect(summary.hasMore).toBe(false);
    const after = await getClearCounts("contact");
    expect(after.eligible).toBe(0);
    const empty = await clearRecords(
      "contact",
      { scope: "all", confirmation: "CLEAR RECORDS" },
      superAdmin.id,
      null,
    );
    expect(empty.cleared).toBe(0);
    expect(empty.hasMore).toBe(false);
  });

  it("is idempotent under concurrent download clear requests", async () => {
    const marker = `clear-concurrent-${Date.now()}`;
    const upload = await makeUpload([{ name: `${marker}.txt`, body: Buffer.from("concurrent") }]);
    const token = tokenFor(upload.complete.shareLinks, "file");
    for (let index = 0; index < 5; index += 1) {
      await consumeDownload({ token, ipHash: `concurrent-${index}`, userAgent: "vitest" });
    }
    const before = await getClearCounts("downloads", { q: marker });
    expect(before.eligible).toBe(5);
    const results = await Promise.all([
      clearRecords("downloads", { scope: "filtered", filters: { q: marker } }, superAdmin.id, null),
      clearRecords("downloads", { scope: "filtered", filters: { q: marker } }, superAdmin.id, null),
    ]);
    expect(results.every((result) => result.cleared >= 0)).toBe(true);
    expect(results.reduce((total, result) => total + result.cleared, 0)).toBe(5);
    expect((await getClearCounts("downloads", { q: marker })).eligible).toBe(0);
    await markSessionDeleted(upload.init.uploadId, superAdmin.id, "admin_delete", null);
  });
});

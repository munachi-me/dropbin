/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { buildObjectKey } from "@/lib/storage";
import { closePool, query } from "@/lib/db";

const BASE = (process.env.DROPBIN_TEST_BASE_URL ?? "").replace(/\/+$/, "");
const run = BASE ? describe : describe.skip;

const s3 = new S3Client({
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
  forcePathStyle: true,
});

type JsonResult = { status: number; data: any; text: string; headers: Headers };

async function request(path: string, init: RequestInit = {}): Promise<JsonResult> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: response.status, data, text, headers: response.headers };
}

async function uploadObject(uploadId: string, file: { id: string; name: string; type: string }, body: Buffer) {
  await s3.send(
    new PutObjectCommand({
      Bucket: process.env.S3_BUCKET!,
      Key: buildObjectKey(uploadId, file.id, file.name),
      Body: body,
      ContentType: file.type,
    }),
  );
}

async function createHttpUpload(
  files: Array<{ name: string; body: Buffer; type?: string }>,
  settings: {
    mode?: "individual" | "collection";
    collectionName?: string;
    password?: string;
    expirationHours?: number;
    downloadLimit?: number;
  } = {},
) {
  const mode = settings.mode ?? (files.length > 1 ? "collection" : "individual");
  const init = await request("/api/uploads/init", {
    method: "POST",
    body: JSON.stringify({
      planSlug: "free",
      files: files.map((file) => ({ name: file.name, size: file.body.length, type: file.type ?? "text/plain" })),
      settings: {
        mode,
        collectionName: settings.collectionName,
        password: settings.password,
        expirationHours: settings.expirationHours ?? 1,
        downloadLimit: settings.downloadLimit ?? 5,
      },
    }),
  });
  expect(init.status).toBe(201);
  for (const file of files) {
    const serverFile = init.data.files.find((item: { name: string }) => item.name === file.name);
    await uploadObject(init.data.uploadId, serverFile, file.body);
  }
  const complete = await request("/api/uploads/complete", {
    method: "POST",
    body: JSON.stringify({ uploadId: init.data.uploadId, uploadSecret: init.data.uploadSecret }),
  });
  expect(complete.status).toBe(200);
  return { init: init.data, complete: complete.data };
}

run("HTTP application", () => {
  beforeAll(async () => {
    await query(
      `TRUNCATE download_events, deletion_jobs, share_links, management_tokens, files, collections,
         upload_sessions, audit_logs, admin_sessions, cleanup_runs, contact_messages, rate_limits
       RESTART IDENTITY CASCADE`,
    );
    await query("DELETE FROM admins WHERE username LIKE 'http-%'");
  });

  afterAll(async () => {
    await closePool();
  });

  it("serves the public website and health endpoint", async () => {
    for (const path of ["/", "/features", "/how-it-works", "/pricing", "/faq", "/privacy", "/terms", "/drop", "/contact"]) {
      const page = await fetch(`${BASE}${path}`);
      expect(page.status, path).toBe(200);
    }
    const health = await request("/api/health");
    expect(health.status).toBe(200);
    expect(health.data.status).toBe("ok");
    const drop = await fetch(`${BASE}/drop`);
    const dropHtml = await drop.text();
    expect(dropHtml).toContain("Workspace");
    expect(dropHtml).toContain("Guest upload");
    expect(dropHtml).toContain("Send files. Keep control.");
    const icon = await fetch(`${BASE}/icon.svg`);
    expect(icon.status).toBe(200);
    expect(await icon.text()).toContain("<svg");
    const og = await fetch(`${BASE}/brand/dropbin-og.png`);
    expect(og.status).toBe(200);
    expect(og.headers.get("content-type")).toContain("image/png");
  });

  it("requires the cleanup secret and is idempotent", async () => {
    const missing = await request("/api/cron/cleanup", { method: "POST" });
    expect(missing.status).toBe(401);
    const wrong = await request("/api/cron/cleanup", {
      method: "POST",
      headers: { authorization: "Bearer wrong-secret" },
    });
    expect(wrong.status).toBe(401);
    const first = await request("/api/cron/cleanup", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(first.status).toBe(200);
    const second = await request("/api/cron/cleanup", {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(second.status).toBe(200);
    expect(second.data.filesDeleted).toBe(0);
  });

  it("completes the guest upload workflow over HTTP", async () => {
    const { init, complete } = await createHttpUpload([{ name: "http-notes.txt", body: Buffer.from("http notes") }]);
    expect(complete.shareLinks).toHaveLength(1);
    const token = complete.shareLinks[0].token;
    expect(init.manageUrl).toContain("/manage/");
    const sharePage = await fetch(`${BASE}/s/${token}`);
    expect(sharePage.status).toBe(200);
    const shareHtml = await sharePage.text();
    expect(shareHtml).toContain("http-notes.txt");
    expect(shareHtml).toContain("Recipient view");
    const info = await request(`/api/s/${token}`);
    expect(info.status).toBe(200);
    expect(info.data.available).toBe(true);
    expect(JSON.stringify(init)).not.toMatch(/secretAccessKey|AWS_SECRET_ACCESS_KEY/i);
    const download = await fetch(`${BASE}/api/s/${token}/download`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toContain("http-notes.txt");
    expect((await download.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it("supports password-protected downloads and rejects wrong passwords", async () => {
    const { complete } = await createHttpUpload([{ name: "http-secret.txt", body: Buffer.from("secret") }], {
      password: "HttpSecret123!",
    });
    const token = complete.shareLinks[0].token;
    const wrong = await fetch(`${BASE}/api/s/${token}/download`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    });
    expect(wrong.status).toBe(401);
    const right = await fetch(`${BASE}/api/s/${token}/download`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "HttpSecret123!" }),
    });
    expect(right.status).toBe(200);
  });

  it("keeps the public collection link and settings while managing files over HTTP", async () => {
    const { init, complete } = await createHttpUpload(
      [
        { name: "http-a.txt", body: Buffer.from("a") },
        { name: "http-b.txt", body: Buffer.from("b") },
      ],
      { collectionName: "HTTP collection", expirationHours: 2, downloadLimit: 5 },
    );
    const token = complete.shareLinks[0].token;
    const managePage = await fetch(`${BASE}/manage/${init.managementToken}`);
    expect(managePage.status).toBe(200);
    const manageHtml = await managePage.text();
    expect(manageHtml).toContain("private");
    expect(manageHtml).toContain("Private management");
    const publicAsManage = await request(`/api/manage/${token}`);
    expect(publicAsManage.status).toBe(404);
    const patch = await fetch(`${BASE}/api/manage/${init.managementToken}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expirationHours: 720 }),
    });
    expect([404, 405]).toContain(patch.status);

    const before = await request(`/api/c/${token}`);
    const addInit = await request(`/api/manage/${init.managementToken}/files/init`, {
      method: "POST",
      body: JSON.stringify({ files: [{ name: "http-added.txt", size: 5, type: "text/plain" }] }),
    });
    expect(addInit.status).toBe(200);
    await uploadObject(addInit.data.sessionId, addInit.data.files[0], Buffer.from("added"));
    const addComplete = await request(`/api/manage/${init.managementToken}/files/complete`, {
      method: "POST",
      body: JSON.stringify({ fileIds: [addInit.data.files[0].id] }),
    });
    expect(addComplete.status).toBe(200);
    const afterAdd = await request(`/api/c/${token}`);
    expect(afterAdd.data.files).toHaveLength(3);
    expect(afterAdd.data.token).toBe(before.data.token);
    expect(afterAdd.data.expiresAt).toBe(before.data.expiresAt);
    expect(afterAdd.data.downloadLimit).toBe(before.data.downloadLimit);

    const remove = await request(`/api/manage/${init.managementToken}/files`, {
      method: "DELETE",
      body: JSON.stringify({ fileIds: [afterAdd.data.files[0].id] }),
    });
    expect(remove.status).toBe(200);
    const afterDelete = await request(`/api/c/${token}`);
    expect(afterDelete.data.files).toHaveLength(2);
    expect(afterDelete.data.token).toBe(before.data.token);
  });

  it("authenticates admins, lists every file and deletes uploads without the guest token", async () => {
    const badLogin = await request("/api/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: "wrong-password" }),
    });
    expect(badLogin.status).toBe(401);
    const login = await request("/api/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }),
    });
    expect(login.status).toBe(200);
    const cookieHeader = login.headers.get("set-cookie");
    expect(cookieHeader).toBeTruthy();
    const cookie = cookieHeader!.split(";")[0];

    const dashboard = await fetch(`${BASE}/admin`, { headers: { cookie } });
    expect(dashboard.status).toBe(200);
    const files = await request("/api/admin/files?status=all&page=1&pageSize=50", { headers: { cookie } });
    expect(files.status).toBe(200);
    expect(files.data.files.length).toBeGreaterThan(0);
    const stats = await request("/api/admin/stats", { headers: { cookie } });
    expect(stats.status).toBe(200);
    expect(stats.data.stats.totalUploads).toBeGreaterThan(0);

    const target = files.data.files[0];
    const deleted = await request(`/api/admin/files/${target.id}`, { method: "DELETE", headers: { cookie } });
    expect(deleted.status).toBe(200);
    expect(deleted.data.results[0].status).toBe("deleted");
    const uploadId = target.sessionId;
    if (uploadId) {
      const deletedUpload = await request(`/api/admin/uploads/${uploadId}`, {
        method: "DELETE",
        headers: { cookie },
      });
      expect(deletedUpload.status).toBe(200);
    }
    const logout = await request("/api/admin/auth/logout", { method: "POST", headers: { cookie } });
    expect(logout.status).toBe(200);
    const afterLogout = await request("/api/admin/files", { headers: { cookie } });
    expect(afterLogout.status).toBe(401);
  });

  it("protects admin pages and APIs from unauthenticated access", async () => {
    const adminPage = await fetch(`${BASE}/admin`, { redirect: "manual" });
    expect([200, 307, 302, 303, 308]).toContain(adminPage.status);
    if (adminPage.status === 200) {
      expect(await adminPage.text()).toContain("/admin/login");
    }
    const files = await request("/api/admin/files");
    expect(files.status).toBe(401);
  });
});

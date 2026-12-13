# DropBin

DropBin is a guest-first file-sharing platform. People can upload files without creating an account, receive a public download link and a separate private management link, and return later to delete files or add more files to an existing collection.

The application is built with Next.js App Router, TypeScript, Neon PostgreSQL and any S3-compatible object store accessed through the AWS SDK v3 S3 client.

## What is included

- Guest uploads with drag and drop, file picker, multiple files, upload queue, per-file and overall progress, cancellation, retry, removal before upload, size and type validation, and upload settings.
- Two links after every completed upload:
  - `/s/[token]` for an individual file.
  - `/c/[token]` for a collection.
  - `/manage/[token]` for the private uploader management page.
- Public download pages with file details, password entry when required, expiry and download-limit information, individual downloads, collection ZIP downloads and download-all.
- Private management that can delete one or many files and add files to an existing collection. Original settings cannot be changed after completion.
- Separate `/admin` application with initial super-admin, additional administrators, roles, permissions, audit history, global file and collection management, deletion retry and cleanup monitoring.
- Database-driven plans, entitlements, public pricing, platform settings and contact messages.
- Server-side enforcement of expiry, download limits, passwords, file sizes, MIME types, plan limits and permissions.
- Public site pages: `/`, `/features`, `/how-it-works`, `/pricing`, `/faq`, `/contact`, `/privacy`, `/terms` and `/drop`.
- A branded workspace shell for guest upload, share and management pages, with responsive navigation, light and dark themes, toasts, confirmations, loading states, empty states and error states.
- A dedicated admin shell with a sticky sidebar, independently scrolling content, a responsive mobile drawer, a post-login transition screen and route-level loading skeletons. Public support links point to GitHub issues instead of an unmonitored email address.
- Brand assets, web manifest and Open Graph metadata for the DropBin identity.

Paid checkout is intentionally not implemented. Plans are configurable and the entitlement layer is ready for a future payment provider.

## Environment variables

Use these exact names. Do not expose server credentials to browser code.

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
PORT=3000

# Postgres
DATABASE_URL=
DATABASE_URL_POOLED=

# S3-compatible storage
AWS_ENDPOINT_URL_S3=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=
S3_BUCKET=
# Optional: extra browser origins for direct-to-bucket uploads.
S3_CORS_ORIGINS=

# Cron / non-admin HMAC secret
CRON_SECRET=

# ADMIN
ADMIN_USERNAME=
ADMIN_PASSWORD=
ADMIN_SESSION_SECRET=
```

See `.env.example` for a documented template.

### Database connection strategy

- `DATABASE_URL` is the direct Postgres/Neon connection. `scripts/migrate.ts` uses it for migrations. It is also the fallback when no pooled URL is configured.
- `DATABASE_URL_POOLED` is used by the running Next.js application through `lib/db/index.ts`. On Neon, use the `-pooler` host for this value. Seed and cleanup scripts import the same application pool, so they use the pooled URL when it is set. `scripts/storage-setup.ts` does not connect to PostgreSQL.
- The pool is created lazily and capped by `DB_POOL_MAX` (default `5`) to avoid opening unnecessary connections in serverless environments.

### Object storage strategy

All storage operations go through `lib/storage.ts`, which uses `@aws-sdk/client-s3` and `@aws-sdk/s3-presigned-post` with `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` and `S3_BUCKET`. The client uses path-style addressing so it works with S3-compatible providers and LocalStack.

- Browser uploads use short-lived presigned POST policies. Permanent storage credentials never reach the browser.
- PostgreSQL stores object keys and metadata only; file bytes live in the bucket.
- `npm run storage:setup` creates the bucket when the provider permits it and configures CORS for the app URL and any `S3_CORS_ORIGINS` entries.
- `npm run storage:cors:apply` applies CORS; `npm run storage:cors:check` verifies the live rules without changing them. Browser uploads only need `POST`; download bytes are streamed through the app.
- No Supabase Storage, Filebase, Cloudinary, Firebase Storage or application filesystem is used for permanent file storage.

### Plan and entitlement model

Plans are database records managed at `/admin/plans`. Each plan stores per-file, per-upload, collection-size, file-count, expiration and download limits, allowed expiration options, a default expiration, a hard maximum expiration, optional allowed file extensions and feature flags. `lib/services/plans.ts` is the central entitlement service used by upload initialization and by adding files to an existing collection; the server does not trust client-side limits.

The seeded Free plan accepts up to 5 files and 50 MB per upload, 50 MB per file and 50 MB per collection. It offers exactly 15 minutes, 30 minutes and 1 hour, defaults to 1 hour and enforces a hard 1-hour maximum. The plan administrator cannot raise the Free maximum above one hour; the server rejects such a plan update.

## Local setup

Requirements: Node.js 20+, a PostgreSQL database and an S3-compatible bucket.

```bash
npm install
cp .env.example .env.local
# fill in DATABASE_URL, DATABASE_URL_POOLED, the S3 values, CRON_SECRET and the admin values
npm run db:setup
npm run storage:setup
npm run dev
```

`npm run db:setup` applies every file in `migrations/` and then seeds roles, permissions, the default plans, platform settings and the initial super-admin. It is safe to run more than once.

Operational checks: `npm run storage:check` verifies the bucket and CORS, `npm run db:diagnose` reports guest-plan availability, and `npm run db:repair-guest` restores the default Free guest plan if it was disabled without overwriting its limits.

Open `http://localhost:3000`. The upload flow is at `/drop`. The admin login is at `/admin/login`.

### Local Postgres and LocalStack example

A local PostgreSQL and LocalStack configuration looks like this. Integration tests can also run against an isolated Neon database and a separate S3 bucket:

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
PORT=3000
DATABASE_URL=postgresql://dropbin:dropbin@localhost:5432/dropbin
DATABASE_URL_POOLED=postgresql://dropbin:dropbin@localhost:5432/dropbin
AWS_ENDPOINT_URL_S3=http://localhost:4566
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
AWS_REGION=us-east-1
S3_BUCKET=dropbin
CRON_SECRET=replace-with-at-least-32-random-characters
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-this-to-a-strong-password
ADMIN_SESSION_SECRET=replace-with-at-least-32-random-characters
```

## Initial administrator provisioning

1. Set `CRON_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET`.
2. Run `npm run db:seed` (or `npm run db:setup`).
3. Sign in at `/admin/login` with the configured username and password. These credentials initialize the first account; changing `ADMIN_PASSWORD` later does not rewrite the stored hash. Use the Administrators page or another super-admin to rotate it.

The password is hashed with scrypt before it is written to PostgreSQL. The plaintext password is never stored, logged, returned by an API or exposed to browser code. `CRON_SECRET` authenticates the cleanup endpoint and keys non-admin IP hashes. `ADMIN_SESSION_SECRET` is used only to sign HTTP-only admin session cookies. Both must be at least 32 characters and must be different values.

There is no public admin-registration page. The first super-admin can create additional administrators from `/admin/admins`, assign roles and permissions, suspend or reactivate accounts, reset passwords and review activity. The last active super-admin cannot be demoted, suspended or removed.

Suggested roles seeded by the application:

- Super Admin — complete platform access.
- Administrator — platform operations without administrator management.
- File Manager — files, collections and cleanup.
- Support — read-only access to uploads, files and audit history.
- Analyst — read-only analytics, plans and records.

## The two-link workflow

After a successful upload the completion screen shows two visually distinct sections:

1. **Public download link** — `/s/[token]` or `/c/[token]`. Recipients can inspect and download the file or collection, enter a password when needed, and see expiry and availability information. This link cannot delete, modify or append files.
2. **Private management link** — `/manage/[token]`. This is for the uploader only. It is not shown again after completion. It can:
   - View the upload, collection and file metadata.
   - Delete one file or multiple selected files.
   - Add more files to an existing collection.
   - Copy the public link.
   - See the original expiry and download-limit information.

The private management page deliberately has no controls for changing expiry, extending expiry, changing download limits, changing or removing the password, or changing other original sharing restrictions. Those values are fixed at completion and enforced by the server.

### Adding files to a collection

`POST /api/manage/[token]/files/init` validates the management token, resolves the existing upload session and collection, checks the original limits and creates pending file records plus presigned upload targets. `POST /api/manage/[token]/files/complete` verifies the uploaded objects, adds them to the same collection and updates counts.

The original public collection link, expiry and download-limit settings are preserved. New files inherit the collection's existing restrictions. Adding files does not create a new management link or a replacement collection link. If the addition would exceed the original file-count or total-size limits, the request is rejected with a clear error. If every file is deleted, the uploader can still add files again while the management link and collection remain valid.

### Management-link expiry

The management link lifetime is controlled by the `management_link_ttl_hours` platform setting (default 168 hours). The effective expiry is the earlier of that setting and the original upload expiration, so the private link never outlives the files it manages. Public download status and management capability are separate concepts: revoking the public link does not invalidate the management token, but an expired upload does. Management tokens are stored as SHA-256 hashes, checked server-side on every management request, and are not included in public API responses or application logs.

## Downloads and expiry

Public download endpoints re-check expiry, link status, file/collection status, passwords and download limits on every request. Expired files become unavailable immediately when the timestamp passes; cleanup is not required for enforcement. Expired and revoked tokens leave a hash-only tombstone so the page can show a distinct state after the original share row is removed, without exposing file metadata.

Password-protected pages hide filenames, sizes, collection names and file lists until the password is verified. A successful verification returns a short-lived, HMAC-signed unlock token for the current page instance. The token is not stored in a cookie, localStorage or sessionStorage, so reloading the page requires the password again. Direct download requests without a valid unlock token are rejected with `PASSWORD_REQUIRED`.

Download limits are updated inside a conditional SQL `UPDATE` transaction, so concurrent requests cannot both consume the last allowed download. Failed or unauthorized attempts do not increment counters. Successful downloads create `download_events` rows and update file and link counters.

Collection downloads are streamed into a ZIP archive with `archiver`; files are not loaded entirely into application memory. Individual downloads stream the object body directly from storage.

## Admin platform

`/admin` is a separate application surface with its own layout and navigation. The admin can see all uploads, files and collections regardless of who uploaded them. Guest management links are never required for admin operations.

Key capabilities:

- Dashboard with real counts and trends from application records: total uploads, active/deleted/expired files, active collections, downloads, storage usage, upload/download trends and recent activity.
- Global searchable, filterable, paginated file management with file details, upload-session and collection inspection, single/bulk deletion, collection deletion, share-link revocation and retry.
- Global collection management with file listings, restrictions and expiry information.
- Cleanup monitoring: expired files awaiting deletion, completed deletions, failed deletions, pending jobs, last cleanup run and errors. Authorized admins can run cleanup manually and retry failed object deletions.
- Database-driven plan management and platform settings.
- Administrator management, roles, permissions and audit history.

Admin deletion follows this order: verify the admin session and permission, record the audit entry, mark the file for deletion, delete the storage object, finalize database state, and reconcile collection and share-link records. If storage deletion fails, the file is marked `deletion_failed`, a failed `deletion_jobs` row is retained with the object key, and the admin sees a retry action. Metadata needed for retry is never removed.

## Automatic cleanup

Cleanup is implemented in `lib/services/cleanup.ts` and is idempotent. It:

1. Finds expired files and files in `deletion_failed`.
2. Creates or reuses deletion jobs.
3. Deletes the object from storage.
4. Updates file, collection, upload-session and share-link records.
5. Expires links and sessions.
6. Records the cleanup run and audit entry.
7. Leaves failed jobs available for retry.

Run it from the admin cleanup page, with `npm run cleanup`, or through the authenticated endpoint:

```bash
curl -X POST https://your-app.example.com/api/cron/cleanup \
  -H "Authorization: Bearer $CRON_SECRET"
```

The endpoint also accepts `x-cleanup-secret: $CRON_SECRET`. `vercel.json` schedules it once daily at 03:00 UTC, which is compatible with Vercel Hobby accounts. On a Pro plan or another scheduler, run it more frequently if desired. The admin cleanup page shows the latest run and failures.

## Database schema

`migrations/001_init.sql` creates the core schema, `migrations/002_free_plan_limits.sql` adds plan-level default/maximum expiration and allowed file types, and `migrations/003_public_link_lifecycle.sql` adds hash-only share tombstones, the 1-hour Free options and the shared management/upload expiry boundary.

- `upload_sessions` — upload session, mode, plan, password hash, expiry, download limit, limits, totals, upload-secret hash, management-link expiry and timestamps.
- `files` — file metadata, object key, MIME type, size, checksum, status, expiry and download count.
- `collections` — collection metadata and aggregate counts.
- `share_links` — public file/collection tokens, status, expiry and download counters.
- `share_link_tombstones` — hash-only expired/revoked/deleted token states used to keep public states distinct after share-row cleanup.
- `management_tokens` — hashed private management tokens with expiry and revocation.
- `plans` and `entitlements` — plan definitions, feature flags and limits.
- `admins`, `admin_sessions`, `roles`, `permissions` and `admin_role_permissions` — administrator authentication and RBAC.
- `audit_logs`, `download_events`, `deletion_jobs`, `cleanup_runs`, `platform_settings`, `rate_limits` and `contact_messages`.

Indexes cover public tokens, status filters, expiry lookups, upload-session and collection relationships, download history and deletion retries. Foreign keys keep file metadata separate from object contents. Internal database IDs are never used as public authorization credentials.

## API and service architecture

Business logic lives in `lib/services/` and is called by route handlers:

- `uploads.ts` — upload initialization, completion, abort and link creation.
- `management.ts` — private management authorization, deletion and adding files.
- `shares.ts` — public link lookup, password checks and download authorization.
- `deletion.ts` — deletion jobs, storage removal, failure recording and retry.
- `cleanup.ts` — scheduled/manual cleanup and monitoring.
- `admin-files.ts` — global file, upload and collection administration.
- `plans.ts` / `plans-admin.ts` — public plans, entitlement validation and plan administration.
- `settings.ts`, `dashboard.ts`, `audit.ts`, `contact.ts` and `bootstrap.ts` — supporting services.

Route handlers use Zod schemas in `lib/validation.ts`, consistent `ApiError` responses and server-side permission checks. CSRF protection rejects cross-origin state-changing requests when an `Origin` header is present. Security headers are configured in `next.config.ts`.

## Production URLs

All public and management URLs are generated from the single canonical `NEXT_PUBLIC_APP_URL`. Do not derive links from the request `Host` header, and do not store absolute URLs in PostgreSQL; only tokens are stored, so existing records automatically use the configured origin.

For the current deployment, set:

```env
NEXT_PUBLIC_APP_URL=https://dropbin-five.vercel.app
```

Trailing slashes are accepted and removed. The value must be an absolute `http` or `https` origin. Set it in Vercel for Production, Preview and Development as appropriate, then redeploy so both the server runtime and client bundle use it.

## Deployment (Vercel + Neon + S3-compatible storage)

1. Create a Neon project and copy the direct and pooled connection strings. Set `DATABASE_URL` to the direct host and `DATABASE_URL_POOLED` to the `-pooler` host. Runtime application queries use the pooled URL; migrations use the direct URL.
2. Create the S3-compatible bucket and credentials. Set `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` and `S3_BUCKET` in Vercel. Keep these server-only.
3. Add `NEXT_PUBLIC_APP_URL`, `PORT=3000`, `CRON_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET`. Use a strong, unique admin password and at least 32 random characters for each secret.
4. Run migrations against the direct database URL before serving traffic:

```bash
DATABASE_URL="$NEON_DIRECT_URL" npm run db:migrate
DATABASE_URL="$NEON_DIRECT_URL" npm run db:seed
```

5. Configure bucket CORS for the production origin. Browser uploads use presigned POST; download bytes are streamed by the app. `npm run storage:setup` creates the bucket when the provider permits it and applies CORS; `npm run storage:cors:check` verifies the live rules.
6. Deploy. Verify `/api/health` reports `database` and `storage` as `ok`, then complete a test upload and confirm the completion screen shows production `/s` or `/c` and `/manage` URLs.
7. Vercel Hobby permits one cron run per day, so `vercel.json` schedules cleanup at `0 3 * * *`. Cleanup is a safety net only: download endpoints enforce expiration immediately. On a Pro plan or another scheduler, increase the frequency.

If you change `NEXT_PUBLIC_APP_URL`, no database rewrite is required. Existing token-based links will render with the new canonical origin on the next request.

## Testing

The repository includes:

- `tests/integration.test.ts` — 35 service-level integration tests against an isolated test PostgreSQL database and test S3 bucket.
- `tests/http.test.ts` — 10 HTTP end-to-end tests. They are skipped unless `DROPBIN_TEST_BASE_URL` points at a running server.

Verified commands:

```bash
npm run typecheck
npm run lint
DROPBIN_TEST_BASE_URL=http://localhost:3100 npm test
npm run build
```

The complete suite is 45 tests: 35 service/integration tests and 10 HTTP tests. The HTTP tests require a running server and are skipped when `DROPBIN_TEST_BASE_URL` is unset.

The suites were executed in this environment against a local PostgreSQL 17 test database and a local S3-compatible test server (moto) using a separate `dropbin-test` bucket. The final run reported 45 passing tests, and the production build completed successfully. The service suite covers single and multiple uploads, collections, aborted uploads, failed-completion retry, invalid/oversized files, unique and invalid tokens, canonical production URL generation, password-protected metadata hiding and unlock tokens, expiry before cleanup, download-limit concurrency, password-attempt rate limiting, missing collection objects, Unicode filenames, expired/revoked tombstones, guest deletion, adding files while preserving links/settings and management lifetime, empty-collection recovery, expired management tokens, upload expiry invalidating management, admin login failures, administrator creation/suspension/removal, last-super-admin protection, global file/upload/collection administration, failed storage deletion and retry, cleanup, dashboard metrics, audit records and plan management. The HTTP suite covers the public pages, GitHub support links, cleanup authorization and idempotency, upload init/complete, share pages, PDF/PNG/ZIP/Unicode downloads, expired and revoked states, password locking and unlock-token downloads, management link separation, immutable settings attempts, collection add/delete, public-link revocation, admin login, sticky admin layout classes, global listing, admin deletion, logout, removal of personal profile routes and unauthenticated access.

To run the HTTP suite locally:

```bash
# terminal 1: build and start the app with the test database and bucket
npm run build
DATABASE_URL=postgres://dropbin:dropbin@localhost:5432/dropbin_test \
DATABASE_URL_POOLED=postgres://dropbin:dropbin@localhost:5432/dropbin_test \
S3_BUCKET=dropbin-test PORT=3100 NEXT_PUBLIC_APP_URL=http://localhost:3100 npm start

# terminal 2
DROPBIN_TEST_BASE_URL=http://localhost:3100 \
TEST_DATABASE_URL=postgres://dropbin:dropbin@localhost:5432/dropbin_test \
TEST_S3_BUCKET=dropbin-test npx vitest run tests/http.test.ts
```

Create the test database and bucket first, apply migrations with `DATABASE_URL=... npm run db:migrate`, and ensure the test server uses the same `CRON_SECRET`, initial admin credentials and S3 endpoint as the test process. `tests/setup-env.ts` defaults the service suite to `localhost:5432/dropbin_test` and `dropbin-test` when the `TEST_*` variables are not set.

## Deployment

### Vercel or another Next.js host

1. Create a Neon project and copy the direct and pooled connection strings into `DATABASE_URL` and `DATABASE_URL_POOLED`.
2. Create an S3-compatible bucket and an access key limited to that bucket.
3. Set every environment variable from the list above. Set `NEXT_PUBLIC_APP_URL` to the final public origin **before building**, because Next.js inlines `NEXT_PUBLIC_*` values into the client bundle.
4. Run `npm run db:setup` once against the production database. It is idempotent.
5. Run `npm run storage:setup` or configure the bucket and CORS manually.
6. Deploy with `npm run build` and `npm run start`, or the platform's Next.js integration.
7. Schedule `POST /api/cron/cleanup` with `Authorization: Bearer $CRON_SECRET` (or `x-cleanup-secret`). Keep the secret server-side.
8. Verify `/api/health`, `/admin/login`, `/drop` and a complete upload/download/management cycle.

`next.config.ts` uses `output: "standalone"`. If you run the output directly, start `.next/standalone/server.js` and copy `.next/static` and `public/` beside it. `next start` works in development and on platforms that handle standalone output, but prints a warning with this configuration.

### Storage CORS

Browser uploads use presigned POST directly to the bucket, so the bucket must allow the exact app origin for `POST` with the headers the browser sends. Downloads are streamed by the application, so `GET`/`HEAD` are not required for normal use. `npm run storage:setup` or `npm run storage:cors:apply` applies this automatically when the provider supports the S3 CORS API; `npm run storage:check` and `npm run storage:cors:check` print and validate the current rules.

A missing CORS rule produces the browser error “Response to preflight request doesn't pass access control check”. Set `NEXT_PUBLIC_APP_URL` to the deployed origin and run `npm run storage:cors:apply` after changing the domain. Use `S3_CORS_ORIGINS` for additional origins such as a custom domain or preview host.

### Security notes

- Keep `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `CRON_SECRET`, `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` server-side only.
- Use HTTPS in production; admin cookies are marked `Secure` when the app URL is HTTPS or `NODE_ENV=production`.
- Back up PostgreSQL and the bucket according to your retention policy.
- Rotate storage keys, `CRON_SECRET` and `ADMIN_SESSION_SECRET` if they are exposed.
- Do not send private management links to recipients. The completion screen and management page both warn about this.

## Known limitations

- Payment checkout and subscription activation are not implemented; paid plans are marked coming soon or rejected at upload initialization.
- The cleanup endpoint uses `CRON_SECRET` as its bearer secret.
- The application does not inspect object contents beyond a MIME prefix check; malware scanning is an operator responsibility.
- `NEXT_PUBLIC_APP_URL` is a build-time value for client bundles. Rebuild after changing it.

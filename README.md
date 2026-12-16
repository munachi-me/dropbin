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
- Separate `/admin` application with initial super-admin, additional administrators, roles, permissions, audit history, global file and collection management, download history, deletion retry, cleanup monitoring and consistent clear-records actions.
- Clear records on admin uploads, downloads, files, collections, deletion history, cleanup history, audit history and the contact inbox. Broad clears require a typed `CLEAR RECORDS` confirmation; active resources, unresolved deletion jobs and security audit entries are protected server-side.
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

Requirements: Node.js 22+ (Vercel currently supports Node.js 22.x, 24.x and 26.x), a PostgreSQL database and an S3-compatible bucket.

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

Public download endpoints re-check expiry, link status, file/collection status, passwords and download limits on every request. Expired files become unavailable immediately when the timestamp passes; cleanup is not required for enforcement. Once an expired upload has been fully purged, its public URL renders the generic "This link has expired or doesn't exist." state and the API returns `LINK_NOT_FOUND`. No token hashes are retained after cleanup.

Password-protected pages hide filenames, sizes, collection names and file lists until the password is verified. A successful verification returns a short-lived, HMAC-signed unlock token for the current page instance. The token is not stored in a cookie, localStorage or sessionStorage, so reloading the page requires the password again. Direct download requests without a valid unlock token are rejected with `PASSWORD_REQUIRED`.

Download limits are updated inside a conditional SQL `UPDATE` transaction, so concurrent requests cannot both consume the last allowed download. Failed or unauthorized attempts do not increment counters. Successful downloads create `download_events` rows and update file and link counters.

Collection downloads are streamed into a ZIP archive with `archiver`; files are not loaded entirely into application memory. Individual downloads stream the object body directly from storage.

## Admin platform

`/admin` is a separate application surface with its own layout and navigation. The admin can see all uploads, files and collections regardless of who uploaded them. Guest management links are never required for admin operations.

Key capabilities:

- Dashboard with real counts and trends from application records: total uploads, active/deleted/expired files, active collections, downloads, storage usage, upload/download trends and recent activity.
- Global searchable, filterable, paginated file management with file details, upload-session and collection inspection, single/bulk deletion, collection deletion, share-link revocation and retry.
- Global collection management with file listings, restrictions and expiry information.
- Download history with search, type filters and real download events. Clearing download history never deletes files, links, upload sessions or storage objects, and does not reset download-limit counters.
- Clear records on uploads, downloads, files, collections, deletion jobs, cleanup runs, audit history and contact messages. Each action reports cleared, skipped and protected counts; broad clears require `CLEAR RECORDS`.
- Cleanup monitoring: expired files awaiting deletion, completed deletions, failed deletions, pending jobs, last cleanup run and errors. Authorized admins can run cleanup manually and retry failed object deletions.
- Database-driven plan management and platform settings.
- Administrator management, roles, permissions and audit history.

Admin deletion follows this order: verify the admin session and permission, record the audit entry, mark the file for deletion, delete the storage object, finalize database state, and reconcile collection and share-link records. If storage deletion fails, the file is marked `deletion_failed`, a failed `deletion_jobs` row is retained with the object key, and the admin sees a retry action. Metadata needed for retry is never removed.

### Clear records

Clear records is separate from deletion. It removes only eligible historical database rows from admin listings and never deletes a storage object. Every action is authorized server-side with `records.clear` (or `audit.clear` for audit history), validated, bounded to 500 rows per batch, and recorded in the audit log.

| Admin page | Clears | Protects |
| --- | --- | --- |
| Uploads | Expired or deleted sessions with no retained files, unresolved deletion jobs or live links. Also removes the session's completed links, management tokens, download events and completed deletion jobs. | Active uploads, retained files, live links, failed/pending/processing deletion jobs and retry metadata. |
| Downloads | Download-event history rows. | Files, share links, upload sessions, storage objects and per-link download counters. |
| Files | Metadata for files whose storage objects are confirmed deleted. | Active/expired files whose objects exist, files with unresolved deletion jobs and files with live links. |
| Collections | Historical collections from expired/deleted uploads with no retained files, unresolved deletion jobs or live links. | Active uploads, retained files, live links, failed deletion jobs and the upload session itself. |
| Cleanup — deletion jobs | Completed deletion jobs. | Pending, processing and failed jobs, including object keys and errors needed for retry. |
| Cleanup — cleanup runs | Finished completed, partial or failed cleanup runs. | Currently running cleanup runs. |
| Audit log | Operational audit entries older than 90 days. | Admin, audit, security and clear-records actions, plus all recent entries. |
| Contact | Contact form messages. | Uploads, files, share links, download events and audit records. |

The UI provides selected, filtered or all-eligible scopes where the page supports selection or filters. All-eligible clears, and filtered clears with no meaningful filter, require typing `CLEAR RECORDS`. A response always includes the number cleared, skipped and remaining, plus reasons for skipped records; the action never reports a partial batch as fully complete.

## Automatic cleanup

Cleanup is implemented in `lib/services/cleanup.ts` and is idempotent. It:

1. Marks expired links and upload sessions expired.
2. Finds every file belonging to an expired upload, individually expired files, failed deletions and abandoned uploads in bounded batches.
3. Creates or reuses deletion jobs and deletes each object from storage.
4. Updates file, collection, upload-session and share-link records.
5. Purges an expired upload only after every file object is confirmed deleted and no pending, processing or failed deletion job remains. This removes its files, share links, management tokens, collection, download events and completed deletion jobs.
6. Keeps failed deletion jobs and their object keys so an administrator can retry.
7. Records the cleanup run and audit entry. Completed runs, completed deletion jobs and old download events are pruned under retention policies; audit logs are preserved.

Run it from the admin cleanup page, with `npm run cleanup`, or through the authenticated endpoint:

```bash
curl -X POST https://your-app.example.com/api/cron/cleanup \
  -H "Authorization: Bearer $CRON_SECRET"
```

The endpoint also accepts `x-cleanup-secret: $CRON_SECRET`. `vercel.json` schedules it once daily at 03:00 UTC, which is compatible with Vercel Hobby accounts. Vercel Hobby rejects schedules that run more than once per day with "Hobby accounts are limited to daily cron jobs"; upgrade to Pro before changing the schedule to every 5–10 minutes. The admin cleanup page shows the latest run and failures.

## Database schema

`migrations/001_init.sql` creates the core schema, `migrations/002_free_plan_limits.sql` adds plan-level default/maximum expiration and allowed file types, `migrations/003_public_link_lifecycle.sql` adds the 1-hour Free options and the shared management/upload expiry boundary, `migrations/004_remove_share_link_tombstones.sql` removes the obsolete tombstone table now that expired uploads are purged completely, and `migrations/005_clear_records_permissions.sql` seeds the `records.clear` and `audit.clear` permissions and grants them to the appropriate roles.

- `upload_sessions` — upload session, mode, plan, password hash, expiry, download limit, limits, totals, upload-secret hash, management-link expiry and timestamps.
- `files` — file metadata, object key, MIME type, size, checksum, status, expiry and download count.
- `collections` — collection metadata and aggregate counts.
- `share_links` — public file/collection tokens, status, expiry and download counters.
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

- `tests/integration.test.ts` — 40 service-level integration tests against an isolated test PostgreSQL database and test S3 bucket.
- `tests/http.test.ts` — 13 HTTP end-to-end tests. They are skipped unless `DROPBIN_TEST_BASE_URL` points at a running server.

Verified commands:

```bash
npm run typecheck
npm run lint
DROPBIN_TEST_BASE_URL=http://localhost:3100 npm test
npm run build
```

The complete suite is 64 tests: 50 service/integration tests and 14 HTTP tests. The HTTP tests require a running server and are skipped when `DROPBIN_TEST_BASE_URL` is unset.

The suites were executed in this environment against a local PostgreSQL 17 test database and a local S3-compatible test server (moto) using a separate `dropbin-test` bucket. The final run reported 50 passing service/integration tests and 14 passing HTTP tests, and the production build completed successfully. The service suite covers single and multiple uploads, collections, aborted uploads, failed-completion retry, invalid/oversized files, unique and invalid tokens, canonical production URL generation, password-protected metadata hiding, password hash compatibility, file and collection verify endpoints, unlock tokens, missing-password and exhausted-link precedence, expiry before cleanup, download-limit concurrency, password-attempt rate limiting, missing collection objects, Unicode filenames, complete expired-upload purge, failed cleanup retry and metadata preservation, guest deletion, adding files while preserving links/settings and management lifetime, empty-collection recovery, expired management tokens, upload expiry invalidating management, admin login failures, administrator creation/suspension/removal, last-super-admin protection, global file/upload/collection administration, failed storage deletion and retry, cleanup, dashboard metrics, audit records, plan management and clear-records behavior. Clear-records coverage includes selected file metadata, protected active files and failed deletion jobs, filtered upload clears with active-upload protection, collection clears without session deletion, download-history clears without object or counter changes, completed-job and finished-run clears, old audit retention rules, 550-row bounded batches, empty datasets, dashboard totals after clearing, foreign-key integrity and concurrent clear idempotency. The HTTP suite covers the public pages, GitHub support links, cleanup authorization and idempotency, upload init/complete, share pages, PDF/PNG/ZIP/Unicode downloads, expired and revoked states, file and collection password locking, exhausted protected links, generic purged-link states, unlock-token downloads, management link separation, immutable settings attempts, collection add/delete, public-link revocation, admin login, sticky admin layout classes, global listing, admin deletion, logout, removal of personal profile routes, unauthenticated access, clear-records authorization, typed confirmation and admin clear-records pages.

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
2. In Vercel, open Project Settings → Build and Deployment → Node.js Version and select a supported LTS version (22.x, 24.x or 26.x). `package.json` declares `engines.node >=22.0.0`; Node.js 18 fails because Next.js 16 requires Node.js 20.9 or newer and the AWS SDK requires Node.js 20 or newer.
3. Create an S3-compatible bucket and an access key limited to that bucket.
4. Set every environment variable from the list above. Set `NEXT_PUBLIC_APP_URL` to the final public origin **before building**, because Next.js inlines `NEXT_PUBLIC_*` values into the client bundle.
5. Run `npm run db:setup` once against the production database. It is idempotent.
6. Run `npm run storage:setup` or configure the bucket and CORS manually.
7. Deploy with `npm run build` and `npm run start`, or the platform's Next.js integration.
8. Schedule `POST /api/cron/cleanup` with `Authorization: Bearer $CRON_SECRET` (or `x-cleanup-secret`). Keep the secret server-side.
9. Verify `/api/health`, `/admin/login`, `/drop` and a complete upload/download/management cycle.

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

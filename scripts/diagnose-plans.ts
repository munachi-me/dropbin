import { config } from "dotenv";
import { Client } from "pg";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

type PlanRow = {
  slug: string;
  name: string;
  price_cents: number;
  is_active: boolean;
  is_coming_soon: boolean;
  is_default: boolean;
  max_file_size_bytes: string;
  max_upload_size_bytes: string;
  max_files_per_upload: number;
  max_collection_size_bytes: string;
  allowed_expiration_hours: number[];
  download_limits: number[];
};

async function main() {
  if (!process.env.DATABASE_URL?.trim()) throw new Error("DATABASE_URL is required.");
  const client = new Client({ connectionString: process.env.DATABASE_URL?.trim() });
  await client.connect();
  try {
    const db = await client.query<{ database: string; schema: string }>(
      "SELECT current_database() AS database, current_schema() AS schema",
    );
    console.log(`Database: ${db.rows[0].database} (schema ${db.rows[0].schema})`);

    const migrations = await client
      .query<{ version: string; applied_at: Date }>("SELECT version, applied_at FROM schema_migrations ORDER BY version")
      .catch(() => null);
    if (!migrations) {
      console.log("Migrations: NOT APPLIED (schema_migrations is missing)");
      return;
    }
    console.log(`Migrations: ${migrations.rows.map((row) => row.version).join(", ") || "none"}`);

    const plans = await client.query<PlanRow>(
      `SELECT slug, name, price_cents, is_active, is_coming_soon, is_default,
         max_file_size_bytes, max_upload_size_bytes, max_files_per_upload,
         max_collection_size_bytes, allowed_expiration_hours, download_limits
       FROM plans ORDER BY display_order, price_cents`,
    );
    console.log("\nPlans:");
    for (const plan of plans.rows) {
      console.log(
        [
          `  ${plan.slug}`,
          plan.name,
          plan.price_cents === 0 ? "free" : `$${(plan.price_cents / 100).toFixed(2)}`,
          plan.is_active ? "active" : "inactive",
          plan.is_coming_soon ? "coming-soon" : "available",
          plan.is_default ? "default" : "not-default",
          `file=${plan.max_file_size_bytes}`,
          `upload=${plan.max_upload_size_bytes}`,
          `files=${plan.max_files_per_upload}`,
          `collection=${plan.max_collection_size_bytes}`,
          `expirations=${plan.allowed_expiration_hours.join("/")}`,
          `downloads=${plan.download_limits.join("/")}`,
        ].join(" | "),
      );
    }

    const eligible = plans.rows.filter(
      (plan) => plan.is_active && !plan.is_coming_soon && plan.price_cents === 0,
    );
    const free = plans.rows.find((plan) => plan.slug === "free");
    const defaults = plans.rows.filter((plan) => plan.is_default);
    console.log("\nGuest upload diagnosis:");
    console.log(`  Eligible free plans: ${eligible.length}`);
    console.log(`  Free plan exists: ${free ? "yes" : "no"}`);
    console.log(`  Default plans: ${defaults.length}${defaults.length === 1 ? "" : " (expected exactly 1)"}`);
    if (eligible.length === 0) {
      console.log("  Result: GUEST UPLOADS UNAVAILABLE");
      if (!free) console.log("  Cause: no plan with the free slug exists.");
      else if (!free.is_active) console.log("  Cause: the Free plan is inactive.");
      else if (free.is_coming_soon) console.log("  Cause: the Free plan is coming soon.");
      else if (free.price_cents > 0) console.log("  Cause: the Free plan has a non-zero price.");
      console.log("  Repair: run `npm run db:repair-guest` or use Admin → Plans → Restore guest uploads.");
    } else {
      const serving = eligible.find((plan) => plan.is_default) ?? eligible[0];
      console.log(`  Result: GUEST UPLOADS AVAILABLE via ${serving.name} (${serving.slug})`);
    }

    if (free) {
      const entitlements = await client.query<{ feature_key: string; enabled: boolean; limit_value: string | null }>(
        `SELECT e.feature_key, e.enabled, e.limit_value
         FROM entitlements e JOIN plans p ON p.id = e.plan_id
         WHERE p.slug = 'free' ORDER BY e.feature_key`,
      );
      console.log(`  Free plan entitlements: ${entitlements.rows.length}`);
    }

    const counts = await client.query<{ sessions: string; files: string; admins: string }>(
      `SELECT (SELECT count(*) FROM upload_sessions) AS sessions,
              (SELECT count(*) FROM files) AS files,
              (SELECT count(*) FROM admins) AS admins`,
    );
    console.log(`\nRecords: ${counts.rows[0].sessions} uploads, ${counts.rows[0].files} files, ${counts.rows[0].admins} admins`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Diagnostic failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

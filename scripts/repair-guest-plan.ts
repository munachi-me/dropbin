import { config } from "dotenv";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { restoreGuestPlan } = await import("@/lib/services/bootstrap");
  const { getGuestPlanStatus } = await import("@/lib/services/plans");
  const { closePool } = await import("@/lib/db");

  const plan = await restoreGuestPlan(null, null);
  const status = await getGuestPlanStatus();
  console.log(
    `Guest plan restored: ${plan.name} (${plan.slug}); eligible=${status.eligible}; defaults=${status.defaultCount}`,
  );
  await closePool();
}

main().catch((error) => {
  console.error(`Guest plan repair failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

import { config } from "dotenv";

config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { ensureBootstrap } = await import("@/lib/services/bootstrap");
  const { closePool } = await import("@/lib/db");
  await ensureBootstrap();
  console.log("bootstrap complete: roles, permissions, plans, settings and bootstrap super-admin are ready");
  await closePool();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

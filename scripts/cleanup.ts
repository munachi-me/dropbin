import { config } from "dotenv";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { runCleanup } = await import("@/lib/services/cleanup");
  const { closePool } = await import("@/lib/db");
  const summary = await runCleanup({ triggeredBy: "script" });
  console.log(JSON.stringify(summary, null, 2));
  await closePool();
  if (summary.status === "failed") process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

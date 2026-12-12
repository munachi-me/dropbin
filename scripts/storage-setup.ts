import { config } from "dotenv";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { getStorage } = await import("@/lib/storage");
  const { appUrl } = await import("@/lib/env");
  const storage = getStorage();
  await storage.ensureBucket();
  console.log("storage bucket exists");
  try {
    await storage.configureBucketCors([appUrl()]);
    console.log(`CORS configured for ${appUrl()}`);
  } catch (error) {
    console.warn(
      "Could not configure bucket CORS automatically. Configure it in the storage console:",
      error instanceof Error ? error.message : error,
    );
  }
  const healthy = await storage.health();
  console.log(`storage health: ${healthy ? "ok" : "unavailable"}`);
  if (!healthy) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

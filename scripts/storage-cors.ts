import { config } from "dotenv";
import { GetBucketCorsCommand } from "@aws-sdk/client-s3";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { applyStorageCors, expectedStorageCors, validateStorageCors } = await import("@/lib/storage-cors");
  const { getS3Client } = await import("@/lib/storage");
  const { getEnv } = await import("@/lib/env");

  const env = getEnv();
  const checkOnly = process.argv.includes("--check");
  const apply = process.argv.includes("--apply") || !checkOnly;
  const expected = expectedStorageCors();

  console.log(`Storage endpoint: ${env.AWS_ENDPOINT_URL_S3}`);
  console.log(`Storage bucket:   ${env.S3_BUCKET}`);
  console.log(`Expected origins: ${expected.origins.join(", ")}`);
  console.log(`Expected methods: ${expected.methods.join(", ")}`);

  if (apply) {
    await applyStorageCors();
    console.log("Applied bucket CORS rules.");
  }

  const cors = await getS3Client().send(new GetBucketCorsCommand({ Bucket: env.S3_BUCKET }));
  const validation = validateStorageCors(cors.CORSRules);

  console.log(`Current origins:  ${validation.origins.length ? validation.origins.join(", ") : "none"}`);
  console.log(`Current methods:  ${validation.methods.length ? validation.methods.join(", ") : "none"}`);
  console.log(`Current headers:  ${validation.headers.length ? validation.headers.join(", ") : "none"}`);
  console.log(`Expose headers:   ${validation.exposeHeaders.length ? validation.exposeHeaders.join(", ") : "none"}`);
  console.log(`Max age seconds:  ${validation.maxAgeSeconds || "none"}`);

  for (const warning of validation.warnings) console.warn(`Warning: ${warning}`);
  if (!validation.ok) {
    for (const error of validation.errors) console.error(`Error: ${error}`);
    throw new Error("Bucket CORS is not correctly configured.");
  }
  console.log("CORS verification passed.");
}

main().catch((error) => {
  console.error(`CORS operation failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

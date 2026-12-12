import { config } from "dotenv";
import { GetBucketCorsCommand } from "@aws-sdk/client-s3";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const { applyStorageCors, configuredCorsOrigins } = await import("@/lib/storage-cors");
  const { getS3Client } = await import("@/lib/storage");
  const { getEnv } = await import("@/lib/env");

  const origins = configuredCorsOrigins();
  await applyStorageCors();
  console.log(`Applied S3 CORS origins: ${origins.join(", ")}`);

  const result = await getS3Client().send(
    new GetBucketCorsCommand({ Bucket: getEnv().S3_BUCKET }),
  );
  for (const rule of result.CORSRules ?? []) {
    console.log(
      JSON.stringify({
        origins: rule.AllowedOrigins,
        methods: rule.AllowedMethods,
        headers: rule.AllowedHeaders,
        exposeHeaders: rule.ExposeHeaders,
      }),
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

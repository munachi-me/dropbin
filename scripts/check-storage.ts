import { config } from "dotenv";
import {
  DeleteObjectCommand,
  GetBucketCorsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

if (process.env.ENV_FILE) config({ path: process.env.ENV_FILE });
config({ path: ".env.local" });
config({ path: ".env" });

async function main() {
  const required = ["AWS_ENDPOINT_URL_S3", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_REGION", "S3_BUCKET"] as const;
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Missing storage variables: ${missing.join(", ")}`);
  const env = (key: (typeof required)[number]) => process.env[key]!.trim();

  const client = new S3Client({
    endpoint: env("AWS_ENDPOINT_URL_S3"),
    region: env("AWS_REGION"),
    forcePathStyle: true,
    credentials: {
      accessKeyId: env("AWS_ACCESS_KEY_ID"),
      secretAccessKey: env("AWS_SECRET_ACCESS_KEY"),
    },
  });
  const Bucket = env("S3_BUCKET");
  await client.send(new HeadBucketCommand({ Bucket }));
  console.log("Storage: bucket reachable");
  const { validateStorageCors } = await import("@/lib/storage-cors");
  let corsRules;
  try {
    const cors = await client.send(new GetBucketCorsCommand({ Bucket }));
    corsRules = cors.CORSRules;
  } catch {
    corsRules = undefined;
  }
  const validation = validateStorageCors(corsRules);
  console.log(
    `Storage: CORS rules: ${validation.origins.length ? validation.origins.join("|") : "none"} -> ${validation.methods.join(",") || "none"}`,
  );
  for (const warning of validation.warnings) console.warn(`Storage: warning: ${warning}`);
  if (!validation.ok) {
    for (const error of validation.errors) console.error(`Storage: CORS error: ${error}`);
    throw new Error("Bucket CORS is not correctly configured. Run npm run storage:cors:apply.");
  }

  if (!process.argv.includes("--write")) {
    console.log("Storage: read-only check complete (pass --write to verify put/get/delete)");
    return;
  }

  const Key = `_dropbin_diagnostics/check-${Date.now()}.txt`;
  const Body = Buffer.from("dropbin storage check");
  await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "text/plain" }));
  const head = await client.send(new HeadObjectCommand({ Bucket, Key }));
  const object = await client.send(new GetObjectCommand({ Bucket, Key }));
  const text = await object.Body?.transformToString();
  if (text !== Body.toString()) throw new Error("Object content did not round-trip.");
  await client.send(new DeleteObjectCommand({ Bucket, Key }));
  console.log(`Storage: put/get/delete ok (${head.ContentLength ?? Body.length} bytes)`);
}

main().catch((error) => {
  console.error(`Storage check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});

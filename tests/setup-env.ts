import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

for (const key of [
  "DATABASE_URL",
  "DATABASE_URL_POOLED",
  "TEST_DATABASE_URL",
  "AWS_ENDPOINT_URL_S3",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_REGION",
  "S3_BUCKET",
  "TEST_S3_BUCKET",
  "NEXT_PUBLIC_APP_URL",
  "CRON_SECRET",
  "ADMIN_SESSION_SECRET",
  "ADMIN_USERNAME",
  "ADMIN_PASSWORD",
]) {
  const value = process.env[key];
  if (value) process.env[key] = value.trim();
}

(process.env as Record<string, string>).NODE_ENV = "test";
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://dropbin:dropbin@localhost:5432/dropbin_test";
process.env.DATABASE_URL_POOLED = process.env.DATABASE_URL;
process.env.AWS_ENDPOINT_URL_S3 ??= "http://localhost:4566";
process.env.AWS_ACCESS_KEY_ID ??= "test";
process.env.AWS_SECRET_ACCESS_KEY ??= "test";
process.env.AWS_REGION ??= "us-east-1";
process.env.S3_BUCKET = process.env.TEST_S3_BUCKET ?? "dropbin-test";
process.env.NEXT_PUBLIC_APP_URL ??= "http://localhost:3000";
process.env.CRON_SECRET ??= "test-cron-secret-0123456789abcdef0123456789abcdef";
process.env.ADMIN_SESSION_SECRET ??= "test-session-secret-0123456789abcdef0123456789abcdef";
process.env.ADMIN_USERNAME = "admin";
process.env.ADMIN_PASSWORD = "TestPassword123!";

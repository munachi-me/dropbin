import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  S3Client,
  S3ServiceException,
  type BucketLocationConstraint,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { Readable } from "node:stream";
import { ApiError, Errors } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { extensionOf } from "@/lib/utils";

export interface UploadPost {
  url: string;
  fields: Record<string, string>;
}

export interface StoredObjectHead {
  size: number;
  contentType: string | null;
  etag: string | null;
}

export interface StorageAdapter {
  createUploadPost(key: string, contentType: string, maxSize: number): Promise<UploadPost>;
  headObject(key: string): Promise<StoredObjectHead | null>;
  getObjectStream(key: string): Promise<{
    stream: Readable;
    size: number;
    contentType: string | null;
  }>;
  readPrefix(key: string, bytes: number): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  ensureBucket(): Promise<void>;
  configureBucketCors(origins: string[]): Promise<void>;
  usage(): Promise<{ objects: number; bytes: number }>;
  health(): Promise<boolean>;
}

type GlobalWithStorage = typeof globalThis & { __dropbinStorage?: StorageAdapter };

const globalForStorage = globalThis as GlobalWithStorage;

let cachedClient: S3Client | null = null;

export function getS3Client(): S3Client {
  if (cachedClient) return cachedClient;
  const env = getEnv();
  cachedClient = new S3Client({
    endpoint: env.AWS_ENDPOINT_URL_S3,
    region: env.AWS_REGION,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
    forcePathStyle: true,
  });
  return cachedClient;
}

function bucket(): string {
  return getEnv().S3_BUCKET;
}

function isNotFound(error: unknown): boolean {
  if (error instanceof S3ServiceException) {
    return error.name === "NotFound" || error.name === "NoSuchKey" || error.$metadata.httpStatusCode === 404;
  }
  return false;
}

function s3Adapter(): StorageAdapter {
  const client = getS3Client();

  return {
    async createUploadPost(key, contentType, maxSize) {
      try {
        const post = await createPresignedPost(client, {
          Bucket: bucket(),
          Key: key,
          Conditions: [
            ["content-length-range", 1, maxSize],
            ["eq", "$Content-Type", contentType],
          ],
          Fields: { "Content-Type": contentType },
          Expires: 3600,
        });
        return { url: post.url, fields: post.fields };
      } catch (error) {
        console.error("[storage] failed to create upload post", error instanceof Error ? error.message : error);
        throw Errors.storage("Could not prepare the upload. Please try again.");
      }
    },

    async headObject(key) {
      try {
        const result = await client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
        return {
          size: Number(result.ContentLength ?? 0),
          contentType: result.ContentType ?? null,
          etag: result.ETag ?? null,
        };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw Errors.storage("Could not read the stored object.");
      }
    },

    async getObjectStream(key) {
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
        if (!result.Body) throw new Error("Empty object body");
        return {
          stream: result.Body as Readable,
          size: Number(result.ContentLength ?? 0),
          contentType: result.ContentType ?? null,
        };
      } catch (error) {
        if (isNotFound(error)) throw Errors.gone("This file is no longer available in storage.");
        throw Errors.storage("Could not read the stored object.");
      }
    },

    async readPrefix(key, bytes) {
      const result = await client.send(
        new GetObjectCommand({ Bucket: bucket(), Key: key, Range: `bytes=0-${Math.max(bytes - 1, 0)}` }),
      );
      if (!result.Body) return Buffer.alloc(0);
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of result.Body as Readable) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        chunks.push(buffer);
        total += buffer.length;
        if (total >= bytes) break;
      }
      return Buffer.concat(chunks).subarray(0, bytes);
    },

    async deleteObject(key) {
      try {
        await client.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
      } catch (error) {
        if (isNotFound(error)) return;
        throw error;
      }
    },

    async ensureBucket() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: bucket() }));
      } catch (error) {
        if (!isNotFound(error)) throw error;
        const region = getEnv().AWS_REGION;
        await client.send(
          new CreateBucketCommand({
            Bucket: bucket(),
            CreateBucketConfiguration:
              region === "us-east-1"
                ? undefined
                : { LocationConstraint: region as BucketLocationConstraint },
          }),
        );
      }
    },

    async configureBucketCors(origins) {
      const normalized = [...new Set(origins.map((origin) => origin.trim().replace(/\/+$/, "")).filter(Boolean))];
      if (normalized.length === 0) throw new Error("At least one CORS origin is required.");
      await client.send(
        new PutBucketCorsCommand({
          Bucket: bucket(),
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: normalized,
                AllowedMethods: ["POST"],
                AllowedHeaders: ["*"],
                ExposeHeaders: ["ETag"],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    },

    async usage() {
      let objects = 0;
      let bytes = 0;
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket(), ContinuationToken: token }),
        );
        for (const object of page.Contents ?? []) {
          objects += 1;
          bytes += Number(object.Size ?? 0);
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return { objects, bytes };
    },

    async health() {
      try {
        await client.send(new HeadBucketCommand({ Bucket: bucket() }));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function getStorage(): StorageAdapter {
  if (!globalForStorage.__dropbinStorage) globalForStorage.__dropbinStorage = s3Adapter();
  return globalForStorage.__dropbinStorage;
}

const BLOCKED_DETECTED_MIME = new Set([
  "application/x-dosexec",
  "application/x-msdownload",
  "application/x-msdos-program",
  "application/vnd.microsoft.portable-executable",
  "application/x-executable",
  "application/x-mach-binary",
  "application/x-sharedlib",
  "application/x-elf",
]);

export function sanitizeFilename(name: string): string {
  const normalized = name.normalize("NFKC");
  const extension = extensionOf(normalized);
  const stemLength = extension ? normalized.length - extension.length - 1 : normalized.length;
  const stem = normalized
    .slice(0, stemLength)
    .replace(/[^A-Za-z0-9._ ()-]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);
  const safeExtension = extension.replace(/[^a-z0-9]/g, "").slice(0, 16);
  const result = `${stem || "file"}${safeExtension ? `.${safeExtension}` : ""}`;
  return result || "file";
}

export function buildObjectKey(sessionId: string, fileId: string, originalName: string): string {
  return `${sessionId}/${fileId}/${sanitizeFilename(originalName)}`;
}

function mimeCompatible(declared: string, detected: string): boolean {
  if (declared === detected) return true;
  if (declared === "application/octet-stream") return true;
  if (declared === "image/jpg" && detected === "image/jpeg") return true;
  if (detected === "application/zip") {
    return /(zip|docx|xlsx|pptx|odt|ods|odp|epub|jar)$/.test(declared);
  }
  if (detected === "text/plain") {
    return declared.startsWith("text/") || ["application/json", "application/csv", "application/xml"].includes(declared);
  }
  if (detected === "application/xml") return declared.includes("xml");
  if (detected.startsWith("image/") && declared.startsWith("image/")) return false;
  if (detected.startsWith("audio/") && declared.startsWith("audio/")) return true;
  if (detected.startsWith("video/") && declared.startsWith("video/")) return true;
  return false;
}

export async function verifyObjectMime(key: string, declared: string): Promise<string> {
  const prefix = await getStorage().readPrefix(key, 4096);
  if (prefix.length === 0) throw new ApiError(400, "EMPTY_FILE", "The uploaded file is empty.");
  let detected: string | undefined;
  try {
    const { fileTypeFromBuffer } = await import("file-type");
    detected = (await fileTypeFromBuffer(prefix))?.mime;
  } catch {
    detected = undefined;
  }
  if (!detected) return declared;
  if (BLOCKED_DETECTED_MIME.has(detected)) {
    throw new ApiError(400, "UNSAFE_FILE_TYPE", "Executable files are not allowed.");
  }
  if (!mimeCompatible(declared, detected)) {
    throw new ApiError(
      400,
      "MIME_MISMATCH",
      `The file content does not match the declared type. Detected ${detected}.`,
    );
  }
  return declared === "application/octet-stream" ? detected : declared;
}

function rfc5987Encode(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function contentDisposition(filename: string): string {
  const fallback = filename
    .normalize("NFKC")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_")
    .replace(/[\r\n]/g, "_");
  return `attachment; filename="${fallback || "download"}"; filename*=UTF-8''${rfc5987Encode(filename)}`;
}

export function archiveFilename(name: string): string {
  const cleaned = name.replace(/[^\w .-]+/g, "-").replace(/\s+/g, " ").trim();
  return `${cleaned || "dropbin-collection"}.zip`;
}

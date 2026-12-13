import { hmacSha256, safeEqual, sha256 } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

const UNLOCK_TTL_SECONDS = 5 * 60;

interface UnlockPayload {
  v: 1;
  sid: string;
  kind: "file" | "collection";
  exp: number;
}

function signingKey(): string {
  return hmacSha256("dropbin-download-unlock-v1", getEnv().ADMIN_SESSION_SECRET);
}

export function issueDownloadUnlock(shareId: string, kind: "file" | "collection"): string {
  const payload: UnlockPayload = {
    v: 1,
    sid: sha256(shareId),
    kind,
    exp: Math.floor(Date.now() / 1000) + UNLOCK_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${hmacSha256(encoded, signingKey())}`;
}

export function verifyDownloadUnlock(
  token: string | undefined,
  shareId: string,
  kind: "file" | "collection",
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, signature] = parts;
  if (!safeEqual(hmacSha256(encoded, signingKey()), signature)) return false;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as UnlockPayload;
    return (
      payload.v === 1 &&
      payload.sid === sha256(shareId) &&
      payload.kind === kind &&
      Number.isFinite(payload.exp) &&
      payload.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

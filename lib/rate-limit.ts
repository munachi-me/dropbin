import { query } from "@/lib/db";
import { Errors } from "@/lib/errors";

export type RateLimitResult = { ok: boolean; count: number; resetAt: Date };

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const resetAt = new Date(Date.now() + windowSeconds * 1000);
  const result = await query<{ count: number; reset_at: Date }>(
    `INSERT INTO rate_limits (key, count, reset_at)
     VALUES ($1, 1, $2)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= now() THEN $2 ELSE rate_limits.reset_at END
     RETURNING count, reset_at`,
    [key, resetAt],
  );
  const row = result.rows[0];
  return { ok: row.count <= limit, count: row.count, resetAt: row.reset_at };
}

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  const result = await rateLimit(key, limit, windowSeconds);
  if (!result.ok) throw Errors.rateLimited();
}

export async function clearRateLimit(key: string): Promise<void> {
  await query("DELETE FROM rate_limits WHERE key = $1", [key]);
}

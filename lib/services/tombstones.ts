import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { sha256 } from "@/lib/crypto";

export type TombstoneState = "expired" | "revoked" | "deleted";

export interface ShareTombstoneInput {
  token: string;
  kind: "file" | "collection";
  state: TombstoneState;
  expiredAt?: Date | null;
  revokedAt?: Date | null;
}

/**
 * Minimal, non-sensitive record used to keep an expired/revoked link
 * recognisable after cleanup removes the main share-link row.
 */
export async function recordShareTombstone(
  input: ShareTombstoneInput,
  client?: PoolClient,
): Promise<void> {
  const sql = `INSERT INTO share_link_tombstones (token_hash, kind, state, expired_at, revoked_at)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (token_hash) DO UPDATE SET
      state = CASE
        WHEN share_link_tombstones.state = 'revoked' THEN 'revoked'
        WHEN EXCLUDED.state = 'revoked' THEN 'revoked'
        ELSE EXCLUDED.state
      END,
      expired_at = COALESCE(share_link_tombstones.expired_at, EXCLUDED.expired_at),
      revoked_at = COALESCE(share_link_tombstones.revoked_at, EXCLUDED.revoked_at)`;
  const params = [
    sha256(input.token),
    input.kind,
    input.state,
    input.expiredAt ?? null,
    input.revokedAt ?? null,
  ];
  try {
    if (client) {
      await client.query("SAVEPOINT share_tombstone");
      try {
        await client.query(sql, params);
        await client.query("RELEASE SAVEPOINT share_tombstone");
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT share_tombstone");
        throw error;
      }
    } else {
      await query(sql, params);
    }
  } catch (error) {
    // Tombstones are a convenience for post-cleanup messaging; never abort a
    // live request or deletion transaction because the migration is missing.
    console.error("[shares] tombstone write failed", error instanceof Error ? error.message : error);
  }
}

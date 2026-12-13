import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { sha256 } from "@/lib/crypto";

export type TombstoneState = "expired" | "revoked" | "deleted";

let schemaPromise: Promise<void> | null = null;

/**
 * Defensive bootstrap for deployments that have not run migration 003 yet.
 * The migration remains the source of truth for fresh databases.
 */
export async function ensureTombstoneTable(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await query(`CREATE TABLE IF NOT EXISTS share_link_tombstones (
        token_hash text PRIMARY KEY,
        kind text NOT NULL CHECK (kind IN ('file', 'collection')),
        state text NOT NULL CHECK (state IN ('expired', 'revoked', 'deleted')),
        expired_at timestamptz,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      await query("CREATE INDEX IF NOT EXISTS share_link_tombstones_state_idx ON share_link_tombstones (state)");
    })().catch((error) => {
      schemaPromise = null;
      throw error;
    });
  }
  return schemaPromise;
}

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
    await ensureTombstoneTable();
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

import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";

type GlobalWithPool = typeof globalThis & { __dropbinPool?: Pool };

const globalForPool = globalThis as GlobalWithPool;

function connectionString(): string {
  const value = (process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL)?.trim();
  if (!value) throw new Error("DATABASE_URL_POOLED or DATABASE_URL must be set");
  return value;
}

export function getPool(): Pool {
  if (!globalForPool.__dropbinPool) {
    globalForPool.__dropbinPool = new Pool({
      connectionString: connectionString(),
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
  }
  return globalForPool.__dropbinPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (globalForPool.__dropbinPool) {
    await globalForPool.__dropbinPool.end();
    globalForPool.__dropbinPool = undefined;
  }
}

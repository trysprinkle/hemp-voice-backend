import { Pool } from "pg";
import { env } from "./env";

/** Minimal query interface implemented by pg.Pool/pg.PoolClient; repositories
 * accept this so unit tests can substitute fakes. */
export interface Queryable {
  query(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
}

// Reuse the pool across hot reloads and serverless invocations.
const globalForDb = globalThis as unknown as { __hempVoicePool?: Pool };

export function getPool(): Pool {
  if (!globalForDb.__hempVoicePool) {
    globalForDb.__hempVoicePool = new Pool({
      connectionString: env.databaseUrl,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForDb.__hempVoicePool;
}

export async function withTransaction<T>(
  fn: (client: Queryable) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

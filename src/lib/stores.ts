import type { Queryable } from "./db";
import { generateStoreToken, sha256Hex } from "./crypto";

export interface PartnerStore {
  id: string;
  shopify_domain: string;
  brand_name: string;
  active: boolean;
  consent_disclosure_version: string;
  created_at: string;
}

const STORE_COLUMNS =
  "id, shopify_domain, brand_name, active, consent_disclosure_version, created_at";

/** Looks up an active partner store by its plaintext integration credential. */
export async function findStoreByToken(
  db: Queryable,
  token: string
): Promise<PartnerStore | null> {
  if (!token || token.length < 16) return null;
  const { rows } = await db.query(
    `SELECT ${STORE_COLUMNS} FROM partner_stores
     WHERE api_token_hash = $1 AND active = TRUE`,
    [sha256Hex(token)]
  );
  return (rows[0] as unknown as PartnerStore) ?? null;
}

/** Extracts the integration credential from Authorization: Bearer or
 * X-HempVoice-Token headers. */
export function extractToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  const header = req.headers.get("x-hempvoice-token");
  return header?.trim() || null;
}

export async function createStore(
  db: Queryable,
  input: {
    shopify_domain: string;
    brand_name: string;
    consent_disclosure_version?: string;
  }
): Promise<{ store: PartnerStore; token: string }> {
  const token = generateStoreToken();
  const { rows } = await db.query(
    `INSERT INTO partner_stores
       (shopify_domain, brand_name, consent_disclosure_version, api_token_hash)
     VALUES ($1, $2, $3, $4)
     RETURNING ${STORE_COLUMNS}`,
    [
      input.shopify_domain.toLowerCase(),
      input.brand_name,
      input.consent_disclosure_version ?? "v1",
      sha256Hex(token),
    ]
  );
  return { store: rows[0] as unknown as PartnerStore, token };
}

/** Rotates a store's credential. The old credential stops working instantly;
 * the new plaintext value is returned exactly once. */
export async function rotateStoreToken(
  db: Queryable,
  storeId: string
): Promise<{ store: PartnerStore; token: string } | null> {
  const token = generateStoreToken();
  const { rows } = await db.query(
    `UPDATE partner_stores
     SET api_token_hash = $2, token_rotated_at = now()
     WHERE id = $1
     RETURNING ${STORE_COLUMNS}`,
    [storeId, sha256Hex(token)]
  );
  if (!rows[0]) return null;
  return { store: rows[0] as unknown as PartnerStore, token };
}

export async function listStores(db: Queryable): Promise<PartnerStore[]> {
  const { rows } = await db.query(
    `SELECT ${STORE_COLUMNS} FROM partner_stores ORDER BY created_at`
  );
  return rows as unknown as PartnerStore[];
}

export async function setStoreActive(
  db: Queryable,
  storeId: string,
  active: boolean
): Promise<boolean> {
  const { rowCount } = await db.query(
    "UPDATE partner_stores SET active = $2 WHERE id = $1",
    [storeId, active]
  );
  return (rowCount ?? 0) > 0;
}

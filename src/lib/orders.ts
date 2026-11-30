import { z } from "zod";
import type { Queryable } from "./db";
import { sha256Hex } from "./crypto";
import { isAffirmativeConsent } from "./consent";
import type { PartnerStore } from "./stores";

const trimmed = (max: number) => z.string().trim().min(1).max(max);

/** Contract for POST /api/v1/shopify/orders (sent by Shopify Flow or an
 * equivalent authenticated integration). */
export const orderPayloadSchema = z.object({
  shop_domain: z.string().trim().max(255).optional(),
  order_id: z.union([z.string(), z.number()]).transform((v) => String(v).trim()),
  order_created_at: z.string().trim().max(64).optional(),
  consent: z.union([z.string(), z.boolean()]),
  consent_version: z.string().trim().max(32).optional(),
  residential_address_confirmed: z.boolean().optional(),
  customer: z
    .object({
      first_name: trimmed(100),
      last_name: trimmed(100),
      email: trimmed(320).pipe(z.string().email()),
      address1: trimmed(255),
      address2: z.string().trim().max(255).optional(),
      city: trimmed(100),
      state: trimmed(100),
      zip: trimmed(20),
      country: trimmed(10),
    })
    .optional(),
});

export type OrderPayload = z.infer<typeof orderPayloadSchema>;

export type IntakeResult =
  | { status: "accepted"; authorizationId: string }
  | { status: "duplicate" }
  | { status: "ignored_no_consent" }
  | { status: "invalid"; reason: string };

export function buildIdempotencyKey(
  storeId: string,
  orderId: string,
  consentVersion: string
): string {
  return `hv1_${sha256Hex(`${storeId}:${orderId}:${consentVersion}`)}`;
}

/**
 * Processes a validated order event inside a transaction:
 * - ignores orders without affirmative consent (recorded, nothing stored);
 * - rejects consented orders missing customer data;
 * - stores the authorization exactly once (unique store_id+order_id);
 * - queues a forwarding job keyed by a deterministic idempotency key.
 */
export async function handleOrder(
  db: Queryable,
  store: PartnerStore,
  payload: OrderPayload
): Promise<IntakeResult> {
  const recordEvent = (outcome: string) =>
    db.query(
      "INSERT INTO incoming_events (store_id, order_id, outcome) VALUES ($1, $2, $3)",
      [store.id, payload.order_id, outcome]
    );

  if (payload.shop_domain) {
    const sent = payload.shop_domain.toLowerCase();
    if (sent !== store.shopify_domain.toLowerCase()) {
      await recordEvent("invalid");
      return { status: "invalid", reason: "shop_domain_mismatch" };
    }
  }

  if (!isAffirmativeConsent(payload.consent)) {
    await recordEvent("no_consent");
    return { status: "ignored_no_consent" };
  }

  if (!payload.customer) {
    await recordEvent("invalid");
    return { status: "invalid", reason: "customer_required_when_consented" };
  }

  const consentVersion =
    payload.consent_version || store.consent_disclosure_version;

  // The best available authorization timestamp is the order creation time
  // Shopify recorded; we never fabricate higher precision.
  const createdAt = payload.order_created_at
    ? new Date(payload.order_created_at)
    : null;
  const hasValidTimestamp = createdAt && !Number.isNaN(createdAt.getTime());
  const consentTimestamp = hasValidTimestamp ? createdAt : new Date();
  const timestampSource = hasValidTimestamp
    ? "order_created_at"
    : "received_at";

  const c = payload.customer;
  const { rows } = await db.query(
    `INSERT INTO customer_authorizations
       (store_id, order_id, consent_granted, consent_version,
        consent_timestamp, consent_timestamp_source,
        residential_address_confirmed,
        first_name, last_name, email,
        address1, address2, city, state, zip, country)
     VALUES ($1, $2, TRUE, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (store_id, order_id) DO NOTHING
     RETURNING id`,
    [
      store.id,
      payload.order_id,
      consentVersion,
      consentTimestamp.toISOString(),
      timestampSource,
      payload.residential_address_confirmed ?? false,
      c.first_name,
      c.last_name,
      c.email,
      c.address1,
      c.address2 ?? null,
      c.city,
      c.state,
      c.zip,
      c.country.toUpperCase(),
    ]
  );

  if (!rows[0]) {
    await recordEvent("duplicate");
    return { status: "duplicate" };
  }

  const authorizationId = rows[0].id as string;
  await db.query(
    `INSERT INTO processing_jobs (authorization_id, idempotency_key)
     VALUES ($1, $2)
     ON CONFLICT (idempotency_key) DO NOTHING`,
    [
      authorizationId,
      buildIdempotencyKey(store.id, payload.order_id, consentVersion),
    ]
  );

  await recordEvent("accepted");
  return { status: "accepted", authorizationId };
}

/** Per-store sliding-window rate limit based on recorded intake events. */
export async function isRateLimited(
  db: Queryable,
  storeId: string,
  limitPerMinute: number
): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM incoming_events
     WHERE store_id = $1 AND received_at > now() - interval '1 minute'`,
    [storeId]
  );
  return ((rows[0]?.n as number) ?? 0) >= limitPerMinute;
}

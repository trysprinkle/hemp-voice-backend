import { describe, expect, it } from "vitest";
import {
  buildIdempotencyKey,
  handleOrder,
  orderPayloadSchema,
  type OrderPayload,
} from "@/lib/orders";
import type { Queryable } from "@/lib/db";
import type { PartnerStore } from "@/lib/stores";

const store: PartnerStore = {
  id: "11111111-1111-1111-1111-111111111111",
  shopify_domain: "sprinkle.myshopify.com",
  brand_name: "Sprinkle",
  active: true,
  consent_disclosure_version: "v1",
  created_at: "2026-01-01",
};

/** In-memory stand-in for the three SQL statements handleOrder issues. */
function fakeDb() {
  const authorizations = new Set<string>();
  const events: string[] = [];
  const jobs: string[] = [];
  const db: Queryable = {
    async query(text: string, params?: unknown[]) {
      if (text.includes("INSERT INTO incoming_events")) {
        events.push(params?.[2] as string);
        return { rows: [], rowCount: 1 };
      }
      if (text.includes("INSERT INTO customer_authorizations")) {
        const key = `${params?.[0]}:${params?.[1]}`;
        if (authorizations.has(key)) return { rows: [], rowCount: 0 };
        authorizations.add(key);
        return { rows: [{ id: `auth-${authorizations.size}` }], rowCount: 1 };
      }
      if (text.includes("INSERT INTO processing_jobs")) {
        const idemKey = params?.[1] as string;
        if (!jobs.includes(idemKey)) jobs.push(idemKey);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${text}`);
    },
  };
  return { db, events, jobs };
}

function payload(overrides: Partial<OrderPayload> = {}): OrderPayload {
  return {
    order_id: "1001",
    order_created_at: "2026-11-30T12:00:00Z",
    consent: "yes",
    consent_version: "v1",
    residential_address_confirmed: true,
    customer: {
      first_name: "Jane",
      last_name: "Smith",
      email: "jane@example.com",
      address1: "123 Main Street",
      city: "Scottsdale",
      state: "AZ",
      zip: "85251",
      country: "US",
    },
    ...overrides,
  };
}

describe("handleOrder", () => {
  it("accepts a consented order and queues exactly one job", async () => {
    const { db, events, jobs } = fakeDb();
    const result = await handleOrder(db, store, payload());
    expect(result.status).toBe("accepted");
    expect(events).toEqual(["accepted"]);
    expect(jobs).toHaveLength(1);
  });

  it("ignores orders without affirmative consent and stores nothing", async () => {
    const { db, events, jobs } = fakeDb();
    for (const consent of ["no", "", "false", false as const]) {
      const result = await handleOrder(db, store, payload({ consent }));
      expect(result.status).toBe("ignored_no_consent");
    }
    expect(events).toEqual(Array(4).fill("no_consent"));
    expect(jobs).toHaveLength(0);
  });

  it("suppresses duplicate order events (no second job)", async () => {
    const { db, events, jobs } = fakeDb();
    expect((await handleOrder(db, store, payload())).status).toBe("accepted");
    expect((await handleOrder(db, store, payload())).status).toBe("duplicate");
    expect((await handleOrder(db, store, payload())).status).toBe("duplicate");
    expect(jobs).toHaveLength(1);
    expect(events).toEqual(["accepted", "duplicate", "duplicate"]);
  });

  it("rejects a shop_domain that does not match the authenticated store", async () => {
    const { db, jobs } = fakeDb();
    const result = await handleOrder(
      db,
      store,
      payload({ shop_domain: "other-brand.myshopify.com" })
    );
    expect(result).toEqual({ status: "invalid", reason: "shop_domain_mismatch" });
    expect(jobs).toHaveLength(0);
  });

  it("rejects consented orders without customer data", async () => {
    const { db, jobs } = fakeDb();
    const result = await handleOrder(db, store, payload({ customer: undefined }));
    expect(result).toEqual({
      status: "invalid",
      reason: "customer_required_when_consented",
    });
    expect(jobs).toHaveLength(0);
  });
});

describe("orderPayloadSchema", () => {
  it("coerces numeric order ids and validates the customer block", () => {
    const parsed = orderPayloadSchema.parse({
      order_id: 123456789,
      consent: "yes",
      customer: payload().customer,
    });
    expect(parsed.order_id).toBe("123456789");
  });

  it("rejects malformed emails", () => {
    const result = orderPayloadSchema.safeParse({
      order_id: "1",
      consent: "yes",
      customer: { ...payload().customer!, email: "not-an-email" },
    });
    expect(result.success).toBe(false);
  });
});

describe("buildIdempotencyKey", () => {
  it("is deterministic per store+order+version", () => {
    const a = buildIdempotencyKey(store.id, "1001", "v1");
    expect(a).toBe(buildIdempotencyKey(store.id, "1001", "v1"));
    expect(a).not.toBe(buildIdempotencyKey(store.id, "1002", "v1"));
    expect(a).not.toBe(buildIdempotencyKey("other-store", "1001", "v1"));
    expect(a).toMatch(/^hv1_[0-9a-f]{64}$/);
  });
});

import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { getPool, withTransaction } from "@/lib/db";
import { extractToken, findStoreByToken } from "@/lib/stores";
import {
  handleOrder,
  isRateLimited,
  orderPayloadSchema,
} from "@/lib/orders";
import { log, truncateError } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * Intake endpoint for authenticated order events from participating
 * merchants (Shopify Flow "Send HTTP request" or equivalent).
 * Fast and idempotent: no slow external calls happen here — forwarding is
 * queued and handled by the background processor.
 */
export async function POST(req: Request) {
  if (!env.hempVoiceEnabled) {
    return NextResponse.json(
      { status: "disabled", message: "Hemp Voice intake is currently disabled" },
      { status: 503 }
    );
  }

  const token = extractToken(req);
  const pool = getPool();
  const store = token ? await findStoreByToken(pool, token) : null;
  if (!store) {
    // Unauthorized events are not attributable to a store; log only outcome.
    await pool
      .query(
        "INSERT INTO incoming_events (store_id, order_id, outcome) VALUES (NULL, NULL, 'unauthorized')"
      )
      .catch(() => undefined);
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (await isRateLimited(pool, store.id, env.rateLimitPerMinute)) {
    await pool.query(
      "INSERT INTO incoming_events (store_id, order_id, outcome) VALUES ($1, NULL, 'rate_limited')",
      [store.id]
    );
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = orderPayloadSchema.safeParse(json);
  if (!parsed.success) {
    // Report field paths only — never echo submitted values.
    const fields = parsed.error.issues
      .slice(0, 5)
      .map((i) => i.path.join(".") || "(root)");
    await pool.query(
      "INSERT INTO incoming_events (store_id, order_id, outcome) VALUES ($1, NULL, 'invalid')",
      [store.id]
    );
    return NextResponse.json(
      { error: "invalid_payload", fields },
      { status: 400 }
    );
  }

  try {
    const result = await withTransaction((tx) =>
      handleOrder(tx, store, parsed.data)
    );

    log.info("order event processed", {
      storeId: store.id,
      orderId: parsed.data.order_id,
      status: result.status,
    });

    switch (result.status) {
      case "accepted":
        return NextResponse.json(
          { status: "accepted", order_id: parsed.data.order_id },
          { status: 201 }
        );
      case "duplicate":
        // 200 so Flow treats the retry as settled — no duplicate downstream.
        return NextResponse.json(
          { status: "duplicate", order_id: parsed.data.order_id },
          { status: 200 }
        );
      case "ignored_no_consent":
        return NextResponse.json(
          { status: "ignored_no_consent", order_id: parsed.data.order_id },
          { status: 200 }
        );
      case "invalid":
        return NextResponse.json(
          { error: "invalid_payload", reason: result.reason },
          { status: 400 }
        );
    }
  } catch (err) {
    log.error("order intake failed", {
      storeId: store.id,
      error: truncateError(err),
    });
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

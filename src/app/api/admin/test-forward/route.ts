import { NextResponse } from "next/server";
import { isAuthorizedAdmin } from "@/lib/adminAuth";
import { env } from "@/lib/env";
import {
  forwardToAdvocacyApi,
  type ForwardPayload,
} from "@/lib/forwarder";

export const dynamic = "force-dynamic";

/** Sends a clearly marked synthetic test payload to the configured downstream
 * API. Contains no real customer data, so it is allowed even while
 * ADVOCACY_FORWARDING_ENABLED=false. Nothing is persisted. */
export async function POST(req: Request) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!env.advocacyApiUrl || !env.advocacyApiKey) {
    return NextResponse.json(
      { error: "advocacy_api_not_configured" },
      { status: 409 }
    );
  }

  const payload: ForwardPayload = {
    source: "shopify",
    brand: "HempVoice-Test",
    shop_domain: "hemp-voice-test.invalid",
    order_id: `test-${Date.now()}`,
    consent: {
      granted: true,
      version: "test",
      timestamp: new Date().toISOString(),
      residential_address_confirmed: true,
    },
    customer: {
      first_name: "Test",
      last_name: "Synthetic",
      email: "synthetic-test@example.com",
      address1: "123 Test Street",
      address2: "",
      city: "Testville",
      state: "AZ",
      zip: "85251",
      country: "US",
    },
    test: true,
  };

  const result = await forwardToAdvocacyApi(
    payload,
    `hv1_test_${Date.now().toString(36)}`
  );
  return NextResponse.json({
    sent: true,
    synthetic: true,
    ok: result.ok,
    http_status: result.httpStatus,
    duration_ms: result.durationMs,
    error: result.error,
  });
}

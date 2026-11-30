import { env } from "./env";
import { hmacSha256Hex } from "./crypto";
import { truncateError } from "./logger";

export interface AuthorizationRecord {
  id: string;
  order_id: string;
  consent_version: string;
  consent_timestamp: string | Date;
  residential_address_confirmed: boolean;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
}

export interface ForwardPayload {
  source: "shopify";
  brand: string;
  shop_domain: string;
  order_id: string;
  consent: {
    granted: true;
    version: string;
    timestamp: string;
    residential_address_confirmed: boolean;
  };
  customer: {
    first_name: string;
    last_name: string;
    email: string;
    address1: string;
    address2: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  };
  test?: boolean;
}

export function buildForwardPayload(
  store: { brand_name: string; shopify_domain: string },
  authz: AuthorizationRecord
): ForwardPayload {
  const ts = new Date(authz.consent_timestamp).toISOString();
  return {
    source: "shopify",
    brand: store.brand_name,
    shop_domain: store.shopify_domain,
    order_id: authz.order_id,
    consent: {
      granted: true,
      version: authz.consent_version,
      timestamp: ts,
      residential_address_confirmed: authz.residential_address_confirmed,
    },
    customer: {
      first_name: authz.first_name ?? "",
      last_name: authz.last_name ?? "",
      email: authz.email ?? "",
      address1: authz.address1 ?? "",
      address2: authz.address2 ?? "",
      city: authz.city ?? "",
      state: authz.state ?? "",
      zip: authz.zip ?? "",
      country: authz.country ?? "",
    },
  };
}

export interface ForwardResult {
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  error: string | null;
  /** True when retrying can never succeed (4xx other than 408/429). */
  permanent: boolean;
}

export const FORWARD_TIMEOUT_MS = 10_000;

/**
 * Sends one signed, idempotent JSON POST to the configured advocacy API.
 * A 2xx response means the destination API accepted the data — it does NOT
 * mean a congressional message was delivered.
 */
export async function forwardToAdvocacyApi(
  payload: ForwardPayload,
  idempotencyKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<ForwardResult> {
  const url = env.advocacyApiUrl;
  const apiKey = env.advocacyApiKey;
  if (!url || !apiKey) {
    return {
      ok: false,
      httpStatus: null,
      durationMs: 0,
      error: "advocacy_api_not_configured",
      permanent: false,
    };
  }

  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    "Idempotency-Key": idempotencyKey,
    "User-Agent": "hemp-voice-backend/1.0",
  };
  const signingSecret = env.advocacySigningSecret;
  if (signingSecret) {
    headers["X-HempVoice-Signature"] = hmacSha256Hex(body, signingSecret);
  }

  const started = Date.now();
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    const durationMs = Date.now() - started;
    if (res.ok) {
      return { ok: true, httpStatus: res.status, durationMs, error: null, permanent: false };
    }
    const retryable =
      res.status >= 500 || res.status === 408 || res.status === 429;
    return {
      ok: false,
      httpStatus: res.status,
      durationMs,
      error: `destination_responded_${res.status}`,
      permanent: !retryable,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      durationMs: Date.now() - started,
      error: truncateError(err),
      permanent: false,
    };
  }
}

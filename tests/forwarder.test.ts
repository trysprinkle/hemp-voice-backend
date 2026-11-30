import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildForwardPayload,
  forwardToAdvocacyApi,
  type ForwardPayload,
} from "@/lib/forwarder";
import { hmacSha256Hex } from "@/lib/crypto";

const samplePayload: ForwardPayload = {
  source: "shopify",
  brand: "Sprinkle",
  shop_domain: "sprinkle.myshopify.com",
  order_id: "1001",
  consent: {
    granted: true,
    version: "v1",
    timestamp: "2026-11-30T12:00:00.000Z",
    residential_address_confirmed: true,
  },
  customer: {
    first_name: "Jane",
    last_name: "Smith",
    email: "jane@example.com",
    address1: "123 Main Street",
    address2: "",
    city: "Scottsdale",
    state: "AZ",
    zip: "85251",
    country: "US",
  },
};

beforeEach(() => {
  process.env.ADVOCACY_API_URL = "https://advocacy.example.com/intake";
  process.env.ADVOCACY_API_KEY = "test-api-key";
  process.env.ADVOCACY_SIGNING_SECRET = "signing-secret";
});

afterEach(() => {
  delete process.env.ADVOCACY_API_URL;
  delete process.env.ADVOCACY_API_KEY;
  delete process.env.ADVOCACY_SIGNING_SECRET;
  vi.restoreAllMocks();
});

describe("forwardToAdvocacyApi", () => {
  it("sends a signed, idempotent, authenticated POST", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const result = await forwardToAdvocacyApi(
      samplePayload,
      "hv1_key",
      fetchMock as unknown as typeof fetch
    );

    expect(result.ok).toBe(true);
    expect(result.httpStatus).toBe(200);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://advocacy.example.com/intake");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-api-key");
    expect(headers["Idempotency-Key"]).toBe("hv1_key");
    expect(headers["X-HempVoice-Signature"]).toBe(
      hmacSha256Hex(init.body as string, "signing-secret")
    );
    expect(JSON.parse(init.body as string)).toEqual(samplePayload);
  });

  it("marks 5xx as retryable and 4xx as permanent", async () => {
    const r500 = await forwardToAdvocacyApi(
      samplePayload,
      "k",
      (async () => new Response("err", { status: 503 })) as typeof fetch
    );
    expect(r500.ok).toBe(false);
    expect(r500.permanent).toBe(false);

    const r400 = await forwardToAdvocacyApi(
      samplePayload,
      "k",
      (async () => new Response("bad", { status: 422 })) as typeof fetch
    );
    expect(r400.ok).toBe(false);
    expect(r400.permanent).toBe(true);

    const r429 = await forwardToAdvocacyApi(
      samplePayload,
      "k",
      (async () => new Response("slow down", { status: 429 })) as typeof fetch
    );
    expect(r429.permanent).toBe(false);
  });

  it("treats network errors as retryable with a truncated error", async () => {
    const result = await forwardToAdvocacyApi(samplePayload, "k", (async () => {
      throw new Error("ECONNREFUSED");
    }) as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.permanent).toBe(false);
    expect(result.error).toContain("ECONNREFUSED");
  });

  it("fails fast when the destination is not configured", async () => {
    delete process.env.ADVOCACY_API_URL;
    const fetchMock = vi.fn();
    const result = await forwardToAdvocacyApi(
      samplePayload,
      "k",
      fetchMock as unknown as typeof fetch
    );
    expect(result.ok).toBe(false);
    expect(result.error).toBe("advocacy_api_not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("buildForwardPayload", () => {
  it("builds the documented payload shape", () => {
    const payload = buildForwardPayload(
      { brand_name: "Sprinkle", shopify_domain: "sprinkle.myshopify.com" },
      {
        id: "a1",
        order_id: "1001",
        consent_version: "v1",
        consent_timestamp: "2026-11-30T12:00:00.000Z",
        residential_address_confirmed: true,
        first_name: "Jane",
        last_name: "Smith",
        email: "jane@example.com",
        address1: "123 Main Street",
        address2: null,
        city: "Scottsdale",
        state: "AZ",
        zip: "85251",
        country: "US",
      }
    );
    expect(payload).toEqual(samplePayload);
  });
});

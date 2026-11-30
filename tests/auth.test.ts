import { afterEach, describe, expect, it } from "vitest";
import {
  generateStoreToken,
  hmacSha256Hex,
  sha256Hex,
  timingSafeEqualStr,
} from "@/lib/crypto";
import { extractToken, findStoreByToken } from "@/lib/stores";
import { isValidBasicAuth, isAuthorizedCron } from "@/lib/adminAuth";
import type { Queryable } from "@/lib/db";

function fakeDbWithTokenHash(hash: string): Queryable {
  return {
    async query(_text: string, params?: unknown[]) {
      if (params?.[0] === hash) {
        return {
          rows: [
            {
              id: "store-1",
              shopify_domain: "sprinkle.myshopify.com",
              brand_name: "Sprinkle",
              active: true,
              consent_disclosure_version: "v1",
              created_at: "2026-01-01",
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  };
}

afterEach(() => {
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_USERNAME;
  delete process.env.CRON_SECRET;
});

describe("store credential authentication", () => {
  it("authenticates a store by hashed token", async () => {
    const token = generateStoreToken();
    const db = fakeDbWithTokenHash(sha256Hex(token));
    const store = await findStoreByToken(db, token);
    expect(store?.brand_name).toBe("Sprinkle");
  });

  it("rejects wrong, short, or empty tokens", async () => {
    const token = generateStoreToken();
    const db = fakeDbWithTokenHash(sha256Hex(token));
    expect(await findStoreByToken(db, `${token}x`)).toBeNull();
    expect(await findStoreByToken(db, "short")).toBeNull();
    expect(await findStoreByToken(db, "")).toBeNull();
  });

  it("extracts tokens from Bearer and X-HempVoice-Token headers", () => {
    const bearer = new Request("https://x.test", {
      headers: { authorization: "Bearer hv_live_abc" },
    });
    expect(extractToken(bearer)).toBe("hv_live_abc");

    const custom = new Request("https://x.test", {
      headers: { "x-hempvoice-token": "hv_live_def" },
    });
    expect(extractToken(custom)).toBe("hv_live_def");

    expect(extractToken(new Request("https://x.test"))).toBeNull();
  });
});

describe("crypto primitives", () => {
  it("produces stable HMAC signatures", () => {
    const sig = hmacSha256Hex('{"a":1}', "secret");
    expect(sig).toBe(hmacSha256Hex('{"a":1}', "secret"));
    expect(sig).not.toBe(hmacSha256Hex('{"a":2}', "secret"));
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
  });

  it("timing-safe compare handles unequal lengths", () => {
    expect(timingSafeEqualStr("abc", "abc")).toBe(true);
    expect(timingSafeEqualStr("abc", "abcd")).toBe(false);
    expect(timingSafeEqualStr("", "x")).toBe(false);
  });
});

describe("admin and cron auth", () => {
  it("validates basic auth only when a password is configured", () => {
    const header = `Basic ${Buffer.from("admin:pw").toString("base64")}`;
    expect(isValidBasicAuth(header)).toBe(false); // not configured → locked

    process.env.ADMIN_PASSWORD = "pw";
    expect(isValidBasicAuth(header)).toBe(true);
    expect(
      isValidBasicAuth(`Basic ${Buffer.from("admin:wrong").toString("base64")}`)
    ).toBe(false);
    expect(isValidBasicAuth(null)).toBe(false);
  });

  it("validates the cron secret", () => {
    process.env.CRON_SECRET = "cron-secret";
    const ok = new Request("https://x.test", {
      headers: { authorization: "Bearer cron-secret" },
    });
    const bad = new Request("https://x.test", {
      headers: { authorization: "Bearer nope" },
    });
    expect(isAuthorizedCron(ok)).toBe(true);
    expect(isAuthorizedCron(bad)).toBe(false);
  });
});

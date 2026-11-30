import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/** SHA-256 hex digest. Used to store integration credentials (never plaintext). */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Generates a partner-store integration credential, e.g. hv_live_ab12… */
export function generateStoreToken(): string {
  return `hv_live_${randomBytes(24).toString("hex")}`;
}

/** HMAC-SHA256 hex signature of a request body (outbound request signing). */
export function hmacSha256Hex(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

/** Constant-time string comparison that does not leak length information. */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const da = createHash("sha256").update(a, "utf8").digest();
  const db = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(da, db);
}

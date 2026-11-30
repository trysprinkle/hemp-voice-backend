import { env } from "./env";
import { timingSafeEqualStr } from "./crypto";

/** Admin REST endpoints accept either the X-Admin-Api-Key header (for
 * scripts/CI) or the dashboard's basic-auth credentials (for browser calls
 * made from the /admin UI). */
export function isAuthorizedAdmin(req: Request): boolean {
  const apiKey = env.adminApiKey;
  const headerKey =
    req.headers.get("x-admin-api-key") ??
    (req.headers.get("authorization")?.toLowerCase().startsWith("bearer ")
      ? req.headers.get("authorization")!.slice(7).trim()
      : null);
  if (apiKey && headerKey && timingSafeEqualStr(headerKey, apiKey)) return true;

  return isValidBasicAuth(req.headers.get("authorization"));
}

export function isValidBasicAuth(authorization: string | null): boolean {
  const password = env.adminPassword;
  if (!password || !authorization?.startsWith("Basic ")) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
  } catch {
    return false;
  }
  const sep = decoded.indexOf(":");
  if (sep < 0) return false;
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  return (
    timingSafeEqualStr(user, env.adminUsername) &&
    timingSafeEqualStr(pass, password)
  );
}

/** Verifies the Vercel Cron shared secret (Authorization: Bearer CRON_SECRET). */
export function isAuthorizedCron(req: Request): boolean {
  const secret = env.cronSecret;
  if (!secret) return false;
  const auth = req.headers.get("authorization");
  if (!auth?.toLowerCase().startsWith("bearer ")) return false;
  return timingSafeEqualStr(auth.slice(7).trim(), secret);
}

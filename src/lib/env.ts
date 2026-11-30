/* Environment access. All getters are lazy so `next build` succeeds without
 * runtime secrets. Booleans only treat the exact string "true" as true. */

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return raw.toLowerCase() === "true";
}

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const env = {
  get databaseUrl(): string {
    const v = process.env.DATABASE_URL;
    if (!v) throw new Error("DATABASE_URL is not configured");
    return v;
  },
  get hempVoiceEnabled(): boolean {
    return bool("HEMP_VOICE_ENABLED", true);
  },
  get forwardingEnabled(): boolean {
    return bool("ADVOCACY_FORWARDING_ENABLED", false);
  },
  get advocacyApiUrl(): string | undefined {
    return process.env.ADVOCACY_API_URL || undefined;
  },
  get advocacyApiKey(): string | undefined {
    return process.env.ADVOCACY_API_KEY || undefined;
  },
  get advocacySigningSecret(): string | undefined {
    return process.env.ADVOCACY_SIGNING_SECRET || undefined;
  },
  get adminApiKey(): string | undefined {
    return process.env.ADMIN_API_KEY || undefined;
  },
  get adminUsername(): string {
    return process.env.ADMIN_USERNAME || "admin";
  },
  get adminPassword(): string | undefined {
    return process.env.ADMIN_PASSWORD || undefined;
  },
  get cronSecret(): string | undefined {
    return process.env.CRON_SECRET || undefined;
  },
  get rateLimitPerMinute(): number {
    return int("RATE_LIMIT_PER_MINUTE", 120);
  },
  get retentionDays(): number {
    return int("RETENTION_DAYS", 365);
  },
};

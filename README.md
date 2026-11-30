# Hemp Voice — Shopify Advocacy Consent Backend

Hemp Voice lets customers of participating Shopify stores authorize advocacy
communications through a simple, optional checkout checkbox. After payment,
the store (via Shopify Flow) securely transmits the authorized customer
information to this backend, which records the consent and forwards it to a
configurable downstream advocacy API.

**The downstream API independently handles congressional representative
identification, message generation, and delivery — none of that happens in
this project.**

## Architecture

```
Customer checkout            Merchant store                 Hemp Voice backend (Vercel)
┌─────────────────┐   ┌───────────────────────┐   ┌──────────────────────────────────┐
│ Optional consent │──▶│ Order attribute        │──▶│ POST /api/v1/shopify/orders      │
│ checkbox         │   │ hemp_voice_consent=yes │   │  · per-store credential auth     │
│ (unchecked by    │   │ + Shopify Flow         │   │  · explicit-consent validation   │
│  default)        │   │ "Order paid" workflow  │   │  · duplicate suppression         │
└─────────────────┘   └───────────────────────┘   │  · PostgreSQL consent record     │
                                                   │  · durable job queue             │
                                                   ├──────────────────────────────────┤
                                                   │ Vercel Cron → /api/jobs/process  │
                                                   │  · signed, idempotent forwarding │
                                                   │  · exponential-backoff retries   │
                                                   └───────────────┬──────────────────┘
                                                                   ▼
                                                   Configurable advocacy API (HTTPS)
```

- No public Shopify app, OAuth flow, or app-store review required.
- No credentials or customer data ever touch storefront JavaScript.
- Forwarding is hard-gated by `ADVOCACY_FORWARDING_ENABLED` — while `false`,
  nothing leaves the backend; accepted authorizations wait in the queue.
- A 2xx from the downstream API means it **accepted** the data, not that any
  congressional message was delivered.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/app/api/v1/shopify/orders/` | Authenticated order intake (Shopify Flow target) |
| `src/app/api/health/` | Service health (no secrets/customer data) |
| `src/app/api/jobs/process/` | Cron-driven durable queue processor |
| `src/app/api/admin/` | Protected admin REST: stats, retry, stores, rotate, test-forward, delete-customer |
| `src/app/admin/` | Password-protected admin dashboard |
| `src/lib/` | Consent parsing, auth, forwarding, jobs, stats, crypto |
| `migrations/` + `scripts/migrate.ts` | PostgreSQL schema and migration runner |
| `shopify-app/snippets/hemp-voice-consent.liquid` | Cart checkbox for standard (non-Plus) stores |
| `docs/package-a-shopify-plus.md` | Plus install guide (Checkout Blocks + Flow) |
| `docs/package-b-standard-shopify.md` | Standard install guide (Liquid + Flow) |
| `docs/shopify-flow-setup.md` | Shared Shopify Flow configuration |
| `build_matrix.py`, `data/`, `.github/workflows/refresh-contacts.yml` | Pre-existing congressional contact directory generator (unrelated to the runtime; preserved as-is) |

## API overview

| Endpoint | Auth | Purpose |
| --- | --- | --- |
| `POST /api/v1/shopify/orders` | Store credential (`Authorization: Bearer hv_live_…`) | Receive paid-order events; store consent; queue forwarding |
| `GET /api/health` | none | Liveness + database reachability |
| `GET /api/jobs/process` | `CRON_SECRET` (or admin) | Process due forwarding jobs; PII retention |
| `GET /api/admin/stats` | `X-Admin-Api-Key` or dashboard basic auth | Aggregate processing statistics |
| `POST /api/admin/retry` | admin | Re-queue a failed/dead job (`{"job_id": "…"}`) |
| `GET/POST/PATCH /api/admin/stores` | admin | List / register / (de)activate partner stores |
| `POST /api/admin/stores/rotate` | admin | Rotate a store's integration credential |
| `POST /api/admin/test-forward` | admin | Send one synthetic test record downstream |
| `POST /api/admin/delete-customer` | admin | Redact stored PII (deletion requests) |

Intake responses: `201 accepted`, `200 duplicate`, `200 ignored_no_consent`,
`400 invalid_payload`, `401`, `429`, `503` (service disabled).

## Environment variables

See [.env.example](./.env.example). Summary:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string (SSL in production) |
| `HEMP_VOICE_ENABLED` | no (default `true`) | Master intake switch |
| `ADVOCACY_FORWARDING_ENABLED` | no (default `false`) | While `false`, no customer payload ever leaves the backend |
| `ADVOCACY_API_URL` / `ADVOCACY_API_KEY` | for forwarding | Downstream advocacy API |
| `ADVOCACY_SIGNING_SECRET` | no | HMAC-SHA256 body signing (`X-HempVoice-Signature`) |
| `ADMIN_API_KEY` | yes | Key for `/api/admin/*` |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | yes | Basic auth for `/admin` dashboard |
| `CRON_SECRET` | yes | Shared secret for Vercel Cron |
| `RATE_LIMIT_PER_MINUTE` | no (default 120) | Per-store intake rate limit |
| `RETENTION_DAYS` | no (default 365) | PII redaction window after successful forwarding |

## Deployment (GitHub → Vercel)

1. **Database.** Create a PostgreSQL database (Vercel Postgres, Neon,
   Supabase…). Copy the SSL connection string.
2. **Import the repo in Vercel.** New Project → import
   `trysprinkle/hemp-voice-backend` → framework preset **Next.js** (defaults
   are fine).
3. **Set environment variables** (Project → Settings → Environment Variables)
   from the table above. Generate secrets with `openssl rand -hex 32`. Keep
   `ADVOCACY_FORWARDING_ENABLED=false` until you are ready to go live.
4. **Deploy.** Vercel builds on every push to `main`. The cron in
   [vercel.json](./vercel.json) invokes `/api/jobs/process` every minute.
5. **Run migrations** from your machine (or CI) against the production DB:

   ```bash
   npm install
   DATABASE_URL="postgres://…" npm run migrate
   ```

6. **Smoke test:** `curl https://YOUR-DOMAIN.vercel.app/api/health` →
   `{"status":"ok","database":"ok"}`.

## Connecting Sprinkle (first merchant)

1. **Register the store** and capture the credential (shown exactly once):

   ```bash
   curl -X POST https://YOUR-DOMAIN.vercel.app/api/admin/stores \
     -H "X-Admin-Api-Key: $ADMIN_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"shopify_domain":"sprinkle.myshopify.com","brand_name":"Sprinkle","consent_disclosure_version":"v1"}'
   ```

2. **Install the checkout checkbox** — Sprinkle is on Shopify Plus, so follow
   [docs/package-a-shopify-plus.md](./docs/package-a-shopify-plus.md)
   (Checkout Blocks; exact wording included; unchecked by default).
3. **Create the Flow workflow** per
   [docs/shopify-flow-setup.md](./docs/shopify-flow-setup.md), pasting the
   `hv_live_…` credential into the `Authorization` header.
4. **Test end to end** with the checklist in Package A: consented test order →
   Flow run shows `201 accepted` → record appears on the `/admin` dashboard →
   "Send synthetic test request" verifies downstream connectivity.
5. When the downstream API is ready, set `ADVOCACY_FORWARDING_ENABLED=true`
   and redeploy; queued authorizations forward automatically.

Additional brands repeat steps 1–4 with their own credential. Store data is
isolated: every record is keyed to the authenticated store, and a credential
can only ever act on its own store.

## Reliability & security model

- **Idempotency:** unique `(store_id, order_id)` constraint plus a
  deterministic idempotency key (`sha256(store:order:consent_version)`) sent
  as `Idempotency-Key` — duplicate Flow runs can never cause a second
  downstream submission.
- **Durable queue:** jobs live in PostgreSQL; the every-minute cron claims
  them with `FOR UPDATE SKIP LOCKED` (no unawaited background promises).
  Transient failures retry with exponential backoff (1 m → 5 m → 15 m → 1 h →
  6 h, max 6 attempts) before moving to `dead`; admins can re-queue via
  `POST /api/admin/retry`. Permanent (4xx) failures dead-letter immediately.
- **Credentials:** per-store tokens are stored only as SHA-256 hashes;
  rotation invalidates the old token instantly. Admin surfaces use separate
  keys/basic auth with constant-time comparison.
- **Consent:** only an explicit affirmative value (`yes`/`true`/`1`/`on`)
  counts; anything else is ignored and nothing is stored.
- **Data minimization:** only the documented customer fields are stored; logs
  never contain addresses, emails, credentials, or raw payloads; validation
  errors report field names only. PII is redacted after `RETENTION_DAYS`
  (post-forwarding) and on deletion requests
  (`POST /api/admin/delete-customer`); consent evidence (order id, version,
  timestamp) is retained.

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest: consent parsing, auth, duplicates, forwarding, backoff
npm run dev         # local dev server
DATABASE_URL=… npm run migrate
```

## Congressional contact directory (pre-existing tool)

[build_matrix.py](./build_matrix.py) and [data/](./data) contain a standalone
congressional contact-form directory generated by the
[refresh-contacts workflow](./.github/workflows/refresh-contacts.yml) from the
`unitedstates/congress-legislators` dataset. It is **not used by the runtime
backend** and is preserved unchanged for the downstream advocacy service. Its
original documentation lives at
[docs/congressional-contact-directory.md](./docs/congressional-contact-directory.md).

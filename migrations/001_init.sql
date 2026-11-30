-- Hemp Voice — initial schema

CREATE TABLE IF NOT EXISTS partner_stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shopify_domain TEXT NOT NULL UNIQUE,
  brand_name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  consent_disclosure_version TEXT NOT NULL DEFAULT 'v1',
  -- SHA-256 hex digest of the store's integration credential. The plaintext
  -- credential is shown exactly once at creation/rotation and never stored.
  api_token_hash TEXT NOT NULL UNIQUE,
  token_rotated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every authenticated-or-not intake request outcome, used for stats and
-- per-store rate limiting. Contains no customer PII.
CREATE TABLE IF NOT EXISTS incoming_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store_id UUID REFERENCES partner_stores(id) ON DELETE SET NULL,
  order_id TEXT,
  -- accepted | duplicate | no_consent | invalid | unauthorized | rate_limited
  outcome TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_incoming_events_store_time
  ON incoming_events (store_id, received_at DESC);

CREATE TABLE IF NOT EXISTS customer_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES partner_stores(id),
  order_id TEXT NOT NULL,
  consent_granted BOOLEAN NOT NULL,
  consent_version TEXT NOT NULL,
  consent_timestamp TIMESTAMPTZ NOT NULL,
  -- Where consent_timestamp came from (e.g. order_created_at). We never
  -- fabricate precision beyond what Shopify provides.
  consent_timestamp_source TEXT NOT NULL DEFAULT 'order_created_at',
  residential_address_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  address1 TEXT,
  address2 TEXT,
  city TEXT,
  state TEXT,
  zip TEXT,
  country TEXT,
  pii_redacted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (store_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_authorizations_store
  ON customer_authorizations (store_id, created_at DESC);

CREATE TABLE IF NOT EXISTS processing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id UUID NOT NULL UNIQUE
    REFERENCES customer_authorizations(id) ON DELETE CASCADE,
  -- pending | processing | succeeded | dead
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 6,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at TIMESTAMPTZ,
  last_error TEXT,
  -- Deterministic key so duplicate events can never produce a second
  -- downstream submission: sha256(store_id:order_id:consent_version).
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_due
  ON processing_jobs (status, next_attempt_at);

CREATE TABLE IF NOT EXISTS api_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
  authorization_id UUID NOT NULL,
  idempotency_key TEXT NOT NULL,
  destination_host TEXT NOT NULL,
  attempt INT NOT NULL,
  -- delivered_to_api | failed
  status TEXT NOT NULL,
  http_status INT,
  error TEXT,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submissions_job ON api_submissions (job_id);

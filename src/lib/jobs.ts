import { getPool, type Queryable } from "./db";
import { env } from "./env";
import {
  buildForwardPayload,
  forwardToAdvocacyApi,
  type AuthorizationRecord,
} from "./forwarder";
import { log, truncateError } from "./logger";

/** Exponential backoff schedule (seconds) indexed by completed attempts. */
const BACKOFF_SECONDS = [60, 300, 900, 3600, 21600];

export function backoffSeconds(attempts: number): number {
  const idx = Math.min(Math.max(attempts - 1, 0), BACKOFF_SECONDS.length - 1);
  return BACKOFF_SECONDS[idx];
}

/** Decides the next job state after a failed attempt. */
export function decideFailureTransition(
  attempts: number,
  maxAttempts: number,
  permanent: boolean
): { status: "pending" | "dead"; delaySeconds: number } {
  if (permanent || attempts >= maxAttempts) {
    return { status: "dead", delaySeconds: 0 };
  }
  return { status: "pending", delaySeconds: backoffSeconds(attempts) };
}

interface JobRow {
  id: string;
  authorization_id: string;
  attempts: number;
  max_attempts: number;
  idempotency_key: string;
}

/** Claims up to `limit` due jobs with SKIP LOCKED so overlapping cron
 * invocations never process the same job twice. Also reclaims jobs stuck in
 * "processing" for over 10 minutes (e.g. a crashed invocation). */
async function claimDueJobs(db: Queryable, limit: number): Promise<JobRow[]> {
  const { rows } = await db.query(
    `UPDATE processing_jobs
     SET status = 'processing', locked_at = now(), updated_at = now()
     WHERE id IN (
       SELECT id FROM processing_jobs
       WHERE (status = 'pending' AND next_attempt_at <= now())
          OR (status = 'processing' AND locked_at < now() - interval '10 minutes')
       ORDER BY next_attempt_at
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id, authorization_id, attempts, max_attempts, idempotency_key`,
    [limit]
  );
  return rows as unknown as JobRow[];
}

async function processJob(db: Queryable, job: JobRow): Promise<"succeeded" | "retry" | "dead"> {
  const { rows } = await db.query(
    `SELECT a.id, a.order_id, a.consent_version, a.consent_timestamp,
            a.residential_address_confirmed,
            a.first_name, a.last_name, a.email,
            a.address1, a.address2, a.city, a.state, a.zip, a.country,
            s.brand_name, s.shopify_domain, s.active
     FROM customer_authorizations a
     JOIN partner_stores s ON s.id = a.store_id
     WHERE a.id = $1`,
    [job.authorization_id]
  );
  const row = rows[0] as unknown as
    | (AuthorizationRecord & {
        brand_name: string;
        shopify_domain: string;
        active: boolean;
      })
    | undefined;

  if (!row || !row.active || !row.email) {
    // Missing/redacted record or deactivated store — do not forward.
    await db.query(
      `UPDATE processing_jobs
       SET status = 'dead', last_error = $2, updated_at = now(), locked_at = NULL
       WHERE id = $1`,
      [job.id, row ? "store_inactive_or_pii_redacted" : "authorization_missing"]
    );
    return "dead";
  }

  const attempt = job.attempts + 1;
  const payload = buildForwardPayload(
    { brand_name: row.brand_name, shopify_domain: row.shopify_domain },
    row
  );
  const result = await forwardToAdvocacyApi(payload, job.idempotency_key);

  const destinationHost = (() => {
    try {
      return new URL(env.advocacyApiUrl ?? "").host || "unconfigured";
    } catch {
      return "unconfigured";
    }
  })();

  await db.query(
    `INSERT INTO api_submissions
       (job_id, authorization_id, idempotency_key, destination_host,
        attempt, status, http_status, error, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      job.id,
      job.authorization_id,
      job.idempotency_key,
      destinationHost,
      attempt,
      result.ok ? "delivered_to_api" : "failed",
      result.httpStatus,
      result.error,
      result.durationMs,
    ]
  );

  if (result.ok) {
    await db.query(
      `UPDATE processing_jobs
       SET status = 'succeeded', attempts = $2, last_error = NULL,
           locked_at = NULL, updated_at = now()
       WHERE id = $1`,
      [job.id, attempt]
    );
    log.info("job forwarded", { jobId: job.id, attempt });
    return "succeeded";
  }

  const transition = decideFailureTransition(
    attempt,
    job.max_attempts,
    result.permanent
  );
  await db.query(
    `UPDATE processing_jobs
     SET status = $2, attempts = $3, last_error = $4,
         next_attempt_at = now() + ($5 || ' seconds')::interval,
         locked_at = NULL, updated_at = now()
     WHERE id = $1`,
    [job.id, transition.status, attempt, result.error, transition.delaySeconds]
  );
  log.warn("job attempt failed", {
    jobId: job.id,
    attempt,
    status: transition.status,
    httpStatus: result.httpStatus,
  });
  return transition.status === "dead" ? "dead" : "retry";
}

export interface ProcessSummary {
  claimed: number;
  succeeded: number;
  retried: number;
  dead: number;
  forwardingEnabled: boolean;
}

/** Processes due jobs within a time budget. When forwarding is disabled, no
 * payload leaves the backend and jobs simply wait as "pending". */
export async function processDueJobs(
  budgetMs = 45_000,
  batchSize = 10
): Promise<ProcessSummary> {
  const summary: ProcessSummary = {
    claimed: 0,
    succeeded: 0,
    retried: 0,
    dead: 0,
    forwardingEnabled: env.forwardingEnabled,
  };
  if (!summary.forwardingEnabled) return summary;

  const pool = getPool();
  const deadline = Date.now() + budgetMs;

  while (Date.now() < deadline) {
    const jobs = await claimDueJobs(pool, batchSize);
    if (jobs.length === 0) break;
    summary.claimed += jobs.length;

    for (const job of jobs) {
      if (Date.now() >= deadline) {
        // Release unprocessed claims so the next run picks them up promptly.
        await pool.query(
          `UPDATE processing_jobs
           SET status = 'pending', locked_at = NULL, updated_at = now()
           WHERE id = $1 AND status = 'processing'`,
          [job.id]
        );
        continue;
      }
      try {
        const outcome = await processJob(pool, job);
        if (outcome === "succeeded") summary.succeeded += 1;
        else if (outcome === "retry") summary.retried += 1;
        else summary.dead += 1;
      } catch (err) {
        log.error("job processing crashed", {
          jobId: job.id,
          error: truncateError(err),
        });
        await pool.query(
          `UPDATE processing_jobs
           SET status = 'pending', locked_at = NULL, last_error = $2,
               next_attempt_at = now() + interval '5 minutes', updated_at = now()
           WHERE id = $1`,
          [job.id, truncateError(err)]
        );
        summary.retried += 1;
      }
    }
  }
  return summary;
}

/** Manual admin retry: re-queues a dead or stuck job for immediate attempt. */
export async function retryJob(
  db: Queryable,
  jobId: string
): Promise<"queued" | "not_found" | "already_succeeded"> {
  const { rows } = await db.query(
    "SELECT status FROM processing_jobs WHERE id = $1",
    [jobId]
  );
  if (!rows[0]) return "not_found";
  if (rows[0].status === "succeeded") return "already_succeeded";
  await db.query(
    `UPDATE processing_jobs
     SET status = 'pending', next_attempt_at = now(), locked_at = NULL,
         updated_at = now()
     WHERE id = $1`,
    [jobId]
  );
  return "queued";
}

/** Data retention: redacts customer PII from authorizations that were
 * successfully forwarded more than RETENTION_DAYS ago. */
export async function redactExpiredPii(db: Queryable): Promise<number> {
  const { rowCount } = await db.query(
    `UPDATE customer_authorizations a
     SET first_name = NULL, last_name = NULL, email = NULL,
         address1 = NULL, address2 = NULL, city = NULL, state = NULL,
         zip = NULL, country = NULL, pii_redacted_at = now()
     FROM processing_jobs j
     WHERE j.authorization_id = a.id
       AND j.status = 'succeeded'
       AND a.pii_redacted_at IS NULL
       AND a.created_at < now() - ($1 || ' days')::interval`,
    [env.retentionDays]
  );
  return rowCount ?? 0;
}

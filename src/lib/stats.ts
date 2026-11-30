import type { Queryable } from "./db";

export interface StoreStats {
  store_id: string;
  brand_name: string;
  shopify_domain: string;
  active: boolean;
  authorizations: number;
  jobs_pending: number;
  jobs_succeeded: number;
  jobs_dead: number;
  events_received: number;
  events_no_consent: number;
}

export interface DashboardStats {
  stores_total: number;
  stores_active: number;
  orders_received_total: number;
  authorizations_total: number;
  /** Opt-in % only when a valid denominator exists (stores that also report
   * non-consent orders); null otherwise. */
  opt_in_percent: number | null;
  forwards_succeeded: number;
  forwards_failed_attempts: number;
  jobs_pending: number;
  jobs_dead: number;
  by_store: StoreStats[];
}

export async function getDashboardStats(db: Queryable): Promise<DashboardStats> {
  const [stores, events, jobs, submissions, byStore] = await Promise.all([
    db.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE active)::int AS active
       FROM partner_stores`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE outcome IN ('accepted','duplicate','no_consent'))::int AS orders_received,
              count(*) FILTER (WHERE outcome = 'accepted')::int AS accepted,
              count(*) FILTER (WHERE outcome = 'no_consent')::int AS no_consent
       FROM incoming_events`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE status IN ('pending','processing'))::int AS pending,
              count(*) FILTER (WHERE status = 'dead')::int AS dead
       FROM processing_jobs`
    ),
    db.query(
      `SELECT count(*) FILTER (WHERE status = 'delivered_to_api')::int AS delivered,
              count(*) FILTER (WHERE status = 'failed')::int AS failed
       FROM api_submissions`
    ),
    db.query(
      `SELECT s.id AS store_id, s.brand_name, s.shopify_domain, s.active,
              (SELECT count(*) FROM customer_authorizations a WHERE a.store_id = s.id)::int AS authorizations,
              (SELECT count(*) FROM processing_jobs j JOIN customer_authorizations a ON a.id = j.authorization_id
                WHERE a.store_id = s.id AND j.status IN ('pending','processing'))::int AS jobs_pending,
              (SELECT count(*) FROM processing_jobs j JOIN customer_authorizations a ON a.id = j.authorization_id
                WHERE a.store_id = s.id AND j.status = 'succeeded')::int AS jobs_succeeded,
              (SELECT count(*) FROM processing_jobs j JOIN customer_authorizations a ON a.id = j.authorization_id
                WHERE a.store_id = s.id AND j.status = 'dead')::int AS jobs_dead,
              (SELECT count(*) FROM incoming_events e
                WHERE e.store_id = s.id AND e.outcome IN ('accepted','duplicate','no_consent'))::int AS events_received,
              (SELECT count(*) FROM incoming_events e
                WHERE e.store_id = s.id AND e.outcome = 'no_consent')::int AS events_no_consent
       FROM partner_stores s
       ORDER BY s.created_at`
    ),
  ]);

  const authTotal = (await db.query(
    "SELECT count(*)::int AS n FROM customer_authorizations"
  )).rows[0]?.n as number;

  const ev = events.rows[0] as Record<string, number>;
  // A valid opt-in denominator exists only when non-consent orders are also
  // reported; otherwise the percentage would be a meaningless 100%.
  const denominator = (ev.accepted ?? 0) + (ev.no_consent ?? 0);
  const optIn =
    (ev.no_consent ?? 0) > 0 && denominator > 0
      ? Math.round(((ev.accepted ?? 0) / denominator) * 1000) / 10
      : null;

  const st = stores.rows[0] as Record<string, number>;
  const jb = jobs.rows[0] as Record<string, number>;
  const sub = submissions.rows[0] as Record<string, number>;

  return {
    stores_total: st.total ?? 0,
    stores_active: st.active ?? 0,
    orders_received_total: ev.orders_received ?? 0,
    authorizations_total: authTotal ?? 0,
    opt_in_percent: optIn,
    forwards_succeeded: sub.delivered ?? 0,
    forwards_failed_attempts: sub.failed ?? 0,
    jobs_pending: jb.pending ?? 0,
    jobs_dead: jb.dead ?? 0,
    by_store: byStore.rows as unknown as StoreStats[],
  };
}

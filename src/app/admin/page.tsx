import type { CSSProperties } from "react";
import { getPool } from "@/lib/db";
import { getDashboardStats } from "@/lib/stats";
import { TestForwardButton } from "./test-forward-button";

export const dynamic = "force-dynamic";

const card: CSSProperties = {
  background: "#fff",
  border: "1px solid #e1e3e5",
  borderRadius: 8,
  padding: "16px 20px",
  minWidth: 160,
};

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 13, color: "#6d7175" }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

export default async function AdminDashboard() {
  const stats = await getDashboardStats(getPool());
  const forwardingEnabled =
    (process.env.ADVOCACY_FORWARDING_ENABLED || "").toLowerCase() === "true";

  return (
    <main style={{ maxWidth: 960, margin: "40px auto", padding: "0 24px" }}>
      <h1 style={{ fontSize: 22 }}>Hemp Voice — Admin</h1>
      <p style={{ color: forwardingEnabled ? "#108043" : "#b98900" }}>
        Forwarding is <strong>{forwardingEnabled ? "ENABLED" : "DISABLED"}</strong>
        {!forwardingEnabled &&
          " — accepted authorizations are held in the queue and nothing is sent downstream."}
      </p>

      <section
        style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "24px 0" }}
      >
        <Stat label="Active stores" value={`${stats.stores_active} / ${stats.stores_total}`} />
        <Stat label="Orders received" value={stats.orders_received_total} />
        <Stat label="Customer opt-ins" value={stats.authorizations_total} />
        <Stat
          label="Opt-in rate"
          value={stats.opt_in_percent === null ? "n/a*" : `${stats.opt_in_percent}%`}
        />
        <Stat label="Successful forwards" value={stats.forwards_succeeded} />
        <Stat label="Failed attempts" value={stats.forwards_failed_attempts} />
        <Stat label="Jobs pending" value={stats.jobs_pending} />
        <Stat label="Jobs dead" value={stats.jobs_dead} />
      </section>
      {stats.opt_in_percent === null && (
        <p style={{ fontSize: 13, color: "#6d7175" }}>
          * Opt-in rate requires a valid total-order denominator. It appears
          once stores also report non-consent orders.
        </p>
      )}

      <h2 style={{ fontSize: 17, marginTop: 32 }}>Processing status by store</h2>
      <div style={{ ...card, padding: 0, overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
              {[
                "Brand",
                "Domain",
                "Active",
                "Opt-ins",
                "Pending",
                "Forwarded",
                "Dead",
                "Events",
              ].map((h) => (
                <th key={h} style={{ padding: "10px 14px" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.by_store.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: "14px", color: "#6d7175" }}>
                  No partner stores registered yet. Create one with
                  <code> POST /api/admin/stores</code>.
                </td>
              </tr>
            )}
            {stats.by_store.map((s) => (
              <tr key={s.store_id} style={{ borderBottom: "1px solid #f1f2f3" }}>
                <td style={{ padding: "10px 14px" }}>{s.brand_name}</td>
                <td style={{ padding: "10px 14px" }}>{s.shopify_domain}</td>
                <td style={{ padding: "10px 14px" }}>{s.active ? "yes" : "no"}</td>
                <td style={{ padding: "10px 14px" }}>{s.authorizations}</td>
                <td style={{ padding: "10px 14px" }}>{s.jobs_pending}</td>
                <td style={{ padding: "10px 14px" }}>{s.jobs_succeeded}</td>
                <td style={{ padding: "10px 14px" }}>{s.jobs_dead}</td>
                <td style={{ padding: "10px 14px" }}>{s.events_received}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 style={{ fontSize: 17, marginTop: 32 }}>Integration test</h2>
      <p style={{ fontSize: 14, color: "#6d7175" }}>
        Sends one clearly marked synthetic customer record to the configured
        downstream API. No real customer data is used.
      </p>
      <TestForwardButton />
    </main>
  );
}

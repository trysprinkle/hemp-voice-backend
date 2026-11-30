"use client";

import { useState } from "react";

export function TestForwardButton() {
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      // The browser re-sends the dashboard's basic-auth credentials, which
      // the admin API accepts.
      const res = await fetch("/api/admin/test-forward", { method: "POST" });
      const json = await res.json();
      setResult(JSON.stringify(json, null, 2));
    } catch (err) {
      setResult(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        onClick={run}
        disabled={busy}
        style={{
          background: "#008060",
          color: "#fff",
          border: "none",
          borderRadius: 6,
          padding: "10px 18px",
          fontSize: 14,
          cursor: busy ? "wait" : "pointer",
        }}
      >
        {busy ? "Sending…" : "Send synthetic test request"}
      </button>
      {result && (
        <pre
          style={{
            background: "#fff",
            border: "1px solid #e1e3e5",
            borderRadius: 8,
            padding: 14,
            fontSize: 13,
            overflowX: "auto",
          }}
        >
          {result}
        </pre>
      )}
    </div>
  );
}

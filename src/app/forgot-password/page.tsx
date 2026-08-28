"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [needOrg, setNeedOrg] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div data-theme="light" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)", color: "var(--fg)" }}>
      <div style={{ width: 360, maxWidth: "100%", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 28, boxShadow: "var(--shadow-lg)" }}>
        <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>Reset password</div>
        <div style={{ fontSize: 12.5, color: "var(--fg-2)", marginBottom: 18 }}>Enter your account email. If it exists, we will send a reset link.</div>
        {done ? (
          <div style={{ fontSize: 13, color: "var(--st-converted)" }}>If that account exists, a reset link was sent (check the server console in development).</div>
        ) : (
          <>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%", margin: "6px 0 16px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", boxSizing: "border-box" }} />
            {needOrg && (
              <>
                <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Organization</label>
                <input value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Workspace name" style={{ width: "100%", margin: "6px 0 16px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", boxSizing: "border-box" }} />
              </>
            )}
            {err && <div style={{ color: "var(--st-overdue)", fontSize: 12, marginBottom: 10 }}>{err}</div>}
            <button
              onClick={async () => {
                try {
                  await api("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email, organization: organization || undefined }) });
                  setDone(true);
                } catch (e) {
                  const errObj = e as ApiError;
                  if (errObj.data?.reason === "multiple_organizations") setNeedOrg(true);
                  setErr(errObj.message);
                }
              }}
              style={{ width: "100%", padding: 12, border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
            >
              Send reset link
            </button>
          </>
        )}
        <a href="/" style={{ display: "block", marginTop: 16, fontSize: 12, color: "var(--primary)", textDecoration: "none" }}>← Back to sign in</a>
      </div>
    </div>
  );
}

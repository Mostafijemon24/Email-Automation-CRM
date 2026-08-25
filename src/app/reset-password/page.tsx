"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client";
import { Suspense } from "react";

function ResetInner() {
  const sp = useSearchParams();
  const token = sp.get("token") || "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  return (
    <div data-theme="light" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)", color: "var(--fg)" }}>
      <div style={{ width: 360, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 28, boxShadow: "var(--shadow-lg)" }}>
        <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 6 }}>Choose a new password</div>
        {done ? (
          <div style={{ fontSize: 13, color: "var(--st-converted)" }}>Password updated. <a href="/" style={{ color: "var(--primary)" }}>Sign in</a></div>
        ) : (
          <>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>New password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%", margin: "6px 0 16px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit" }} />
            {err && <div style={{ color: "var(--st-overdue)", fontSize: 12, marginBottom: 10 }}>{err}</div>}
            <button onClick={async () => { try { await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) }); setDone(true); } catch (e) { setErr((e as Error).message); } }} style={{ width: "100%", padding: 12, border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Update password</button>
          </>
        )}
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<div data-theme="light">Loading…</div>}><ResetInner /></Suspense>;
}

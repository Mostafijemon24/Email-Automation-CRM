"use client";

import { useCallback, useEffect, useState } from "react";
import { api, fmtDateTime } from "@/lib/client";

type Hook = { id: string; name: string; url: string; isActive: boolean; createdAt: string };
type Log = {
  id: string;
  webhookId: string;
  webhookName: string;
  leadId: string | null;
  responseStatus: number | null;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
};

const card: React.CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow)" };
const inp: React.CSSProperties = { width: "100%", marginTop: 5, padding: "9px 11px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, WebkitAppearance: "none", appearance: "none", outline: "none", boxSizing: "border-box" };
const MONO = "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, monospace";

export function AutomationsView({ onToast }: { onToast: (msg: string, icon?: string, color?: string) => void }) {
  const [hooks, setHooks] = useState<Hook[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const [editing, setEditing] = useState<Hook | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");

  const load = useCallback(async () => {
    const r = await api<{ webhooks: Hook[]; logs: Log[] }>("/api/webhooks");
    setHooks(r.webhooks);
    setLogs(r.logs);
  }, []);

  useEffect(() => {
    load().catch((e) => setErr((e as Error).message || "Could not load webhooks"));
  }, [load]);

  function openCreate() {
    setEditing(null);
    setName("");
    setUrl("");
    setModal("create");
  }

  function openEdit(h: Hook) {
    setEditing(h);
    setName(h.name);
    setUrl(h.url);
    setModal("edit");
  }

  async function save() {
    setBusy(true);
    try {
      if (modal === "edit" && editing) {
        await api("/api/webhooks", { method: "PATCH", body: JSON.stringify({ id: editing.id, name, url }) });
        onToast("Connection updated");
      } else {
        await api("/api/webhooks", { method: "POST", body: JSON.stringify({ name, url }) });
        onToast("Webhook connected");
      }
      setModal(null);
      await load();
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(h: Hook) {
    try {
      await api("/api/webhooks", { method: "PATCH", body: JSON.stringify({ id: h.id, isActive: !h.isActive }) });
      await load();
      onToast(h.isActive ? "Webhook paused" : "Webhook activated");
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    }
  }

  async function remove(h: Hook) {
    if (!window.confirm(`Delete “${h.name}”? New leads will no longer be forwarded there.`)) return;
    try {
      await api("/api/webhooks", { method: "DELETE", body: JSON.stringify({ id: h.id }) });
      await load();
      onToast("Webhook removed", "ph ph-trash", "var(--st-overdue)");
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    }
  }

  async function test(h: Hook) {
    try {
      await api("/api/webhooks", { method: "POST", body: JSON.stringify({ id: h.id, sendTest: true }) });
      await load();
      onToast("Test payload sent");
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    }
  }

  if (err) {
    return (
      <div style={{ ...card, padding: 22 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>Automations & Webhooks</div>
        <p style={{ fontSize: 13, color: "var(--st-overdue)", marginTop: 10 }}>{err}</p>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14, animation: "fadeIn .3s" }}>
      <div style={{ ...card, padding: 22 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: "color-mix(in oklab,var(--primary) 14%,transparent)", color: "var(--primary)", display: "grid", placeItems: "center", flexShrink: 0 }}>
            <i className="ph-bold ph-flow-arrow" style={{ fontSize: 18 }} />
          </span>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Outgoing Webhooks & CRM Connectors</div>
            <div style={{ fontSize: 12.5, color: "var(--fg-3)", marginTop: 4, lineHeight: 1.55 }}>
              When a new lead arrives, Cadence saves it and immediately POSTs JSON to every active destination — n8n, Zapier, Make, HubSpot, or any custom CRM.
            </div>
          </div>
          <button type="button" onClick={openCreate} style={{ padding: "9px 14px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>
            + Add webhook
          </button>
        </div>
      </div>

      <div style={{ ...card, overflow: "hidden" }}>
        {hooks.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "var(--fg-3)" }}>
            <i className="ph ph-plugs" style={{ fontSize: 32, opacity: 0.5 }} />
            <div style={{ fontWeight: 600, color: "var(--fg-2)", marginTop: 10 }}>No CRM connections yet</div>
            <div style={{ fontSize: 12.5, marginTop: 4, maxWidth: 420, marginLeft: "auto", marginRight: "auto", lineHeight: 1.5 }}>
              Create a webhook in n8n, Zapier, or Make, then paste the URL here. New leads will be forwarded automatically.
            </div>
          </div>
        ) : (
          <div className="cd-scroll" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
              <thead>
                <tr style={{ background: "var(--surface-2)" }}>
                  {["Name", "Destination URL", "Status", "Added", ""].map((h) => (
                    <th key={h} style={{ padding: "9px 14px", textAlign: "left", fontSize: 10.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--fg-3)", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hooks.map((h) => (
                  <tr key={h.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "12px 14px" }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{h.name}</div>
                    </td>
                    <td style={{ padding: "12px 14px", fontFamily: MONO, fontSize: 11, color: "var(--fg-2)", maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={h.url}>{h.url}</td>
                    <td style={{ padding: "12px 14px" }}>
                      <button type="button" onClick={() => void toggle(h)} style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 20, border: "none", cursor: "pointer", fontFamily: "inherit", color: h.isActive ? "var(--st-converted)" : "var(--fg-3)", background: h.isActive ? "color-mix(in oklab,var(--st-converted) 14%,transparent)" : "var(--surface-2)" }}>
                        {h.isActive ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td style={{ padding: "12px 14px", fontSize: 11.5, color: "var(--fg-3)", whiteSpace: "nowrap" }}>{fmtDateTime(h.createdAt)}</td>
                    <td style={{ padding: "12px 14px", whiteSpace: "nowrap" }}>
                      <button type="button" onClick={() => void test(h)} title="Send a test payload" style={iconBtn}><i className="ph ph-paper-plane-tilt" /></button>
                      <button type="button" onClick={() => openEdit(h)} title="Edit" style={iconBtn}><i className="ph ph-pencil-simple" /></button>
                      <button type="button" onClick={() => void remove(h)} title="Delete" style={{ ...iconBtn, color: "var(--st-overdue)" }}><i className="ph ph-trash" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ ...card, padding: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Recent deliveries</div>
        <div style={{ fontSize: 12, color: "var(--fg-3)", marginBottom: 12 }}>Status codes from n8n, Zapier, Make, and other destinations.</div>
        {logs.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--fg-3)" }}>No deliveries yet. Add a webhook, then send a lead or click the paper-plane test button.</div>
        ) : (
          <div className="cd-scroll" style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["When", "Connection", "HTTP", "Time", "Error"].map((h) => (
                    <th key={h} style={{ padding: "6px 8px 8px 0", textAlign: "left", fontSize: 10.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--fg-3)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => {
                  const ok = l.responseStatus !== null && l.responseStatus >= 200 && l.responseStatus < 300;
                  return (
                    <tr key={l.id} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px 12px 8px 0", fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{fmtDateTime(l.createdAt)}</td>
                      <td style={{ padding: "8px 12px 8px 0", fontSize: 12, fontWeight: 500 }}>{l.webhookName}</td>
                      <td style={{ padding: "8px 12px 8px 0", fontFamily: MONO, fontSize: 12, color: ok ? "var(--st-converted)" : "var(--st-overdue)" }}>{l.responseStatus ?? "—"}</td>
                      <td style={{ padding: "8px 12px 8px 0", fontFamily: MONO, fontSize: 11, color: "var(--fg-3)" }}>{l.durationMs != null ? `${l.durationMs}ms` : "—"}</td>
                      <td style={{ padding: "8px 0", fontSize: 11, color: "var(--st-overdue)", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.error || ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal && (
        <>
          <div onClick={() => setModal(null)} style={{ position: "fixed", inset: 0, background: "rgba(8,11,16,.4)", zIndex: 70, animation: "fadeIn .15s" }} />
          <div style={{ position: "fixed", inset: 0, zIndex: 71, display: "grid", placeItems: "center", padding: 20, pointerEvents: "none" }}>
            <form
              onSubmit={(e) => { e.preventDefault(); void save(); }}
              style={{ ...card, padding: 22, width: "100%", maxWidth: 460, pointerEvents: "auto", animation: "slideUp .2s" }}
            >
              <div style={{ fontWeight: 700, fontSize: 15 }}>{modal === "edit" ? "Edit webhook" : "Add webhook / CRM connection"}</div>
              <p style={{ fontSize: 12.5, color: "var(--fg-2)", marginTop: 6, lineHeight: 1.5 }}>
                Paste the HTTPS URL from n8n, Zapier Catch Hook, Make, or your CRM. Cadence will POST <span style={{ fontFamily: MONO, fontSize: 11 }}>siteUrl</span>, <span style={{ fontFamily: MONO, fontSize: 11 }}>formName</span>, <span style={{ fontFamily: MONO, fontSize: 11 }}>fields</span>, and <span style={{ fontFamily: MONO, fontSize: 11 }}>date</span>.
              </p>
              <label style={{ display: "block", marginTop: 14, fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>
                Name
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="HubSpot via n8n" style={inp} autoFocus />
              </label>
              <label style={{ display: "block", marginTop: 12, fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>
                Webhook URL
                <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://n8n.example.com/webhook/leads" style={{ ...inp, fontFamily: MONO, fontSize: 12 }} />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
                <button type="button" onClick={() => setModal(null)} style={{ padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>Cancel</button>
                <button type="submit" disabled={busy || !name.trim() || !url.trim()} style={{ padding: "8px 14px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, opacity: busy || !name.trim() || !url.trim() ? 0.6 : 1 }}>
                  {modal === "edit" ? "Save" : "Connect"}
                </button>
              </div>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  width: 30,
  height: 30,
  marginLeft: 4,
  border: "1px solid var(--border)",
  borderRadius: 8,
  background: "var(--surface-2)",
  color: "var(--fg-2)",
  cursor: "pointer",
};

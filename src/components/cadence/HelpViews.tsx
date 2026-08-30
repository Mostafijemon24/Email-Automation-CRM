"use client";

import { useState, type ReactNode } from "react";

const MONO = "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, monospace";
const card: React.CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow)" };

export const SUPPORT_WHATSAPP = "+8801754574545";
export const SUPPORT_WHATSAPP_LINK = "https://wa.me/8801754574545";

const DOC_SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "start",
    title: "Getting started",
    body: (
      <>
        <p>Sign in with your work email. On a computer you trust, leave <b>Remember me</b> checked. Use <b>Forgot password?</b> if you need a reset link.</p>
        <p>New teams: <b>Create an account</b>, fill in your name and organization, then enter the 6-digit email code on <b>Check your email</b>.</p>
      </>
    ),
  },
  {
    id: "nav",
    title: "Menus",
    body: (
      <>
        <p><b>Dashboard</b> is the daily snapshot. <b>Leads</b> is the pipeline. <b>Follow-Up Queue</b> is work due today and overdue. <b>Reports</b> and <b>Staff Performance</b> are analytics.</p>
        <p><b>Setup Center</b> is where you configure the business, team, categories, sources, assignment rules, website capture, and CSV import. <b>Audit Log</b> records who changed what.</p>
      </>
    ),
  },
  {
    id: "leads",
    title: "Working leads",
    body: (
      <>
        <p>Filter the list, save a filter, or <b>Export</b> a CSV. Click a name to open the record. <b>+ New Lead</b> adds someone by hand.</p>
        <p>On the record: <b>Call</b>, <b>Email</b>, <b>SMS</b>, <b>WhatsApp</b>, <b>Add Follow-Up</b>, assign, convert, or close. <b>Clear Lead</b> (trash) archives the lead — it leaves the list; history stays. Use the same icon on each row, or select several and <b>Clear leads</b>.</p>
      </>
    ),
  },
  {
    id: "setup",
    title: "Setup Center",
    body: (
      <>
        <p>Complete the checklist: business profile (timezone drives overdue), invite the team, categories, sources, assignment rules, then connect a website on <b>Capture</b>.</p>
        <p>Copy the ingest URL and secret key for your site or WordPress plugin. Facebook, Instagram, Google Ads, and Google Business use <b>Connect</b> — you sign in; app keys stay on the server.</p>
        <p><b>Send Test Lead</b> on Assignment Rules confirms routing. Import a spreadsheet from <b>Import Leads</b> (Name is required).</p>
      </>
    ),
  },
  {
    id: "wordpress",
    title: "WordPress",
    body: (
      <>
        <p>Download the plugin from Capture, upload it in WordPress (<b>Plugins → Add New → Upload</b>), then <b>Settings → Cadence Leads</b>. Paste the Cadence URL, secret key, and the same form name you used in Capture.</p>
        <p>Optional <b>Category</b> must match a Cadence category name (Cadence will create it if needed). After Save Changes, any public form on the site posts into Cadence. Login, search, comments, and checkout are ignored. Shortcode: <code>[cadence_form]</code>.</p>
      </>
    ),
  },
  {
    id: "roles",
    title: "Roles",
    body: (
      <>
        <p><b>Owner</b> has everything. <b>Manager</b> has almost everything. <b>Sales Agent</b> works assigned leads. <b>Viewer</b> can only look. If a menu is missing, check <b>Setup Center → Team & Roles</b>.</p>
      </>
    ),
  },
];

export function DocumentationView({ onSupport }: { onSupport: () => void }) {
  const [id, setId] = useState(DOC_SECTIONS[0].id);
  const current = DOC_SECTIONS.find((s) => s.id === id) || DOC_SECTIONS[0];
  return (
    <div style={{ animation: "fadeIn .3s", display: "grid", gridTemplateColumns: "220px 1fr", gap: 16, alignItems: "start" }} className="cd-setup-grid">
      <div style={{ ...card, padding: 10 }}>
        <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-3)", padding: "8px 10px 10px" }}>Guide</div>
        {DOC_SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setId(s.id)}
            className={id === s.id ? "cd-nav is-active" : "cd-nav"}
            style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", marginBottom: 2, border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: id === s.id ? 600 : 500, background: id === s.id ? "var(--primary-soft)" : "transparent", color: id === s.id ? "var(--primary)" : "var(--fg-2)" }}
          >
            {s.title}
          </button>
        ))}
      </div>
      <div style={{ ...card, padding: 22 }}>
        <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-.01em" }}>{current.title}</div>
        <div style={{ fontSize: 13, color: "var(--fg-2)", lineHeight: 1.65, marginTop: 12, display: "grid", gap: 10 }}>{current.body}</div>
        <button type="button" onClick={onSupport} style={{ marginTop: 22, padding: "8px 13px", border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600 }}>
          Need help? Open Support
        </button>
      </div>
    </div>
  );
}

export function SupportView() {
  return (
    <div style={{ animation: "fadeIn .3s", maxWidth: 560 }}>
      <div style={{ ...card, padding: 22 }}>
        <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-.01em" }}>Talk to us on WhatsApp</div>
        <p style={{ fontSize: 13, color: "var(--fg-2)", lineHeight: 1.6, margin: "10px 0 18px" }}>
          Message Cadence support and we will help with setup, leads, or your workspace.
        </p>
        <a
          href={SUPPORT_WHATSAPP_LINK}
          target="_blank"
          rel="noreferrer"
          className="cd-primary"
          style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 9, background: "var(--st-converted)", color: "#fff", fontWeight: 600, fontSize: 13, textDecoration: "none", fontFamily: "inherit" }}
        >
          <i className="ph ph-whatsapp-logo" style={{ fontSize: 18 }} />
          Chat on WhatsApp
        </a>
        <div style={{ marginTop: 14, fontSize: 12.5, color: "var(--fg-2)" }}>
          Number: <span style={{ fontFamily: MONO, fontWeight: 600, color: "var(--fg)" }}>{SUPPORT_WHATSAPP}</span>
        </div>
      </div>
      <div style={{ ...card, padding: 22, marginTop: 14 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 10 }}>Before you write</div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--fg-2)", lineHeight: 1.65 }}>
          <li>Form leads not arriving — match the Capture URL, secret key, and form name.</li>
          <li>Wrong category — the WordPress Category field must match a Cadence category name.</li>
          <li>OTP or reset email missing — email delivery on the server is not set.</li>
          <li>Overdue on the wrong day — check Setup Center → Business → Timezone.</li>
        </ul>
      </div>
    </div>
  );
}

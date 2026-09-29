"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { api, initials, statusBg } from "@/lib/client";

export type SetupTab = "checklist" | "business" | "team" | "categories" | "sources" | "rules" | "import" | "capture" | "integrations";

export type SetupBoot = {
  me: { id: string; name: string; email: string; roleKey: string; color: string };
  org: { name: string; businessType?: string; timezone?: string; currency?: string; setupCompletedAt?: string | null };
  categories: { id: string; name: string; color: string; active: boolean; count?: number; defaultAssigneeId?: string | null }[];
  sources: { id: string; name: string; type?: string; description?: string; active?: boolean; count?: number }[];
  staff: { id: string; name: string; email: string; role: string; roleKey: string; color: string; status: string; leads: number }[];
  assignmentRules?: { id: string; categoryId: string; sourceId: string | null; staffId: string }[];
  websites?: { id: string; name?: string; domain?: string; status?: string; sourceId?: string | null; forms?: { id: string; name: string }[] }[];
  testLeadDone?: boolean;
};

type RoleMatrix = {
  roles: { id: string; name: string; key: string }[];
  matrix: { group: string; perms: { key: string; cells: boolean[] }[] }[];
};

const MONO = "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, monospace";
const card: React.CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow)" };
const inp: React.CSSProperties = { width: "100%", marginTop: 5, padding: "9px 11px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, WebkitAppearance: "none", appearance: "none", outline: "none", boxSizing: "border-box" };
const TABS: { id: SetupTab; label: string; icon: string }[] = [
  { id: "checklist", label: "Checklist", icon: "ph-list-checks" },
  { id: "business", label: "Business", icon: "ph-buildings" },
  { id: "team", label: "Team & Roles", icon: "ph-users-three" },
  { id: "categories", label: "Categories", icon: "ph-squares-four" },
  { id: "sources", label: "Lead Sources", icon: "ph-broadcast" },
  { id: "rules", label: "Assignment Rules", icon: "ph-flow-arrow" },
  { id: "capture", label: "Capture", icon: "ph-plugs-connected" },
  { id: "integrations", label: "API & Integrations", icon: "ph-key" },
  { id: "import", label: "Import Leads", icon: "ph-upload-simple" },
];
const SAMPLE_CSV = [
  "Full Name,Mobile,Email Address,Service,Lead Source",
  "Jordan Blake,+1 (415) 555-0199,jordan.blake@gmail.com,Dental Implants,Google Ads",
  "Priya Nair,+1 (312) 555-0148,priya.nair@outlook.com,Teeth Whitening,Facebook",
  "Marcus Vaughn,+1 (713) 555-0122,marcus.v@yahoo.com,Veneers,Referral",
  "Elena Ross,,elena.ross@icloud.com,Dermatology,Instagram",
  "Priya Nair,+1 (312) 555-0148,priya.nair@outlook.com,Teeth Whitening,Facebook",
  "Tom,+1 (206) 555-0170,not-an-email,Physical Therapy,Website Form",
  ",,,Weight Management,Organic Search",
  "Dana Whitfield,+1 (503) 555-0133,dana.w@gmail.com,Estate Planning,Referral",
].join("\n");
const FIELD_OPTS = [
  { v: "skip", l: "— Ignore —" },
  { v: "name", l: "Name" },
  { v: "first", l: "First name" },
  { v: "last", l: "Last name" },
  { v: "email", l: "Email" },
  { v: "phone", l: "Phone" },
  { v: "category", l: "Category" },
  { v: "source", l: "Lead Source" },
  { v: "message", l: "Message" },
];

export function setupIncompleteCount(boot: SetupBoot) {
  return setupChecklist(boot).filter((c) => !c.done).length;
}

export function setupChecklist(boot: SetupBoot) {
  const activeCats = boot.categories.filter((c) => c.active);
  const activeSources = boot.sources.filter((s) => s.active !== false);
  const hasRules = (boot.assignmentRules?.length || 0) > 0 || activeCats.some((c) => c.defaultAssigneeId);
  return [
    { key: "business", label: "Business profile", done: Boolean(boot.org.name), tab: "business" as SetupTab, desc: "Name your workspace and set timezone." },
    { key: "team", label: "Invite your team", done: boot.staff.length > 0, tab: "team" as SetupTab, desc: "Add the staff who will handle leads." },
    { key: "categories", label: "Lead categories", done: activeCats.length > 0, tab: "categories" as SetupTab, desc: "The services or inquiry types you offer." },
    { key: "sources", label: "Lead sources", done: activeSources.length > 0, tab: "sources" as SetupTab, desc: "Where your leads come from." },
    { key: "rules", label: "Assignment rules", done: hasRules, tab: "rules" as SetupTab, desc: "Route each category to the right person." },
    { key: "capture", label: "Connect lead capture", done: (boot.websites?.length || 0) > 0, tab: "capture" as SetupTab, desc: "Point a website form at a lead source." },
    { key: "test", label: "Send a test lead", done: Boolean(boot.testLeadDone), tab: "rules" as SetupTab, desc: "Confirm routing works end to end." },
  ];
}

export function SetupCenter({
  boot,
  roles,
  onToast,
  onReload,
  onInvite,
  onToggleStaff,
  onPerm,
  onGo,
  initialTab,
}: {
  boot: SetupBoot;
  roles: RoleMatrix | null;
  onToast: (msg: string, icon?: string, color?: string) => void;
  onReload: () => Promise<unknown>;
  onInvite: () => void;
  onToggleStaff: (id: string, action: "activate" | "deactivate") => void;
  onPerm: (roleId: string, permissionKey: string, enabled: boolean) => void;
  onGo: (s: "leads" | "websites" | "dashboard") => void;
  initialTab?: SetupTab;
}) {
  const [tab, setTab] = useState<SetupTab>(initialTab || "checklist");
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [testDone, setTestDone] = useState(Boolean(boot.testLeadDone));
  const cl = setupChecklist({ ...boot, testLeadDone: testDone || boot.testLeadDone });
  const done = cl.filter((c) => c.done).length;
  const pct = Math.round((done / cl.length) * 100);

  function selectTab(id: SetupTab) {
    const main = document.querySelector("main.cd-scroll") as HTMLElement | null;
    const y = main?.scrollTop ?? 0;
    setTab(id);
    requestAnimationFrame(() => {
      if (!main) return;
      main.scrollTop = Math.min(y, Math.max(0, main.scrollHeight - main.clientHeight));
    });
  }

  return (
    <div className="cd-setup-grid" style={{ animation: "fadeIn .3s", display: "grid", gridTemplateColumns: "210px 1fr", gap: 18, alignItems: "start", overflowAnchor: "none" }}>
      <div style={{ ...card, padding: 8, position: "sticky", top: 0 }}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectTab(t.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 11px", marginBottom: 1,
                border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, textAlign: "left",
                background: active ? "var(--primary-soft)" : "transparent",
                color: active ? "var(--primary)" : "var(--fg-2)",
                fontWeight: active ? 600 : 500,
              }}
            >
              <i className={`ph ${t.icon}`} style={{ fontSize: 16, width: 17 }} />
              {t.label}
            </button>
          );
        })}
      </div>
      <div>
        {tab === "checklist" && (
          <div style={{ ...card, padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ fontWeight: 700, fontSize: 15 }}>Get Cadence ready</div>
              <span style={{ fontSize: 12, color: "var(--fg-2)", fontFamily: MONO }}>{done} of {cl.length} steps complete</span>
            </div>
            <div style={{ height: 8, borderRadius: 6, background: "var(--surface-3)", overflow: "hidden", marginBottom: 18 }}>
              <div style={{ height: "100%", borderRadius: 6, background: "var(--primary)", width: `${pct}%`, transition: "width .4s" }} />
            </div>
            {cl.map((c) => (
              <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 13, padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
                <i className={c.done ? "ph-fill ph-check-circle" : "ph ph-circle"} style={{ fontSize: 22, color: c.done ? "var(--st-converted)" : "var(--fg-3)", flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{c.label}</div>
                  <div style={{ fontSize: 11.5, color: "var(--fg-3)" }}>{c.desc}</div>
                </div>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => selectTab(c.tab)} style={{ padding: "6px 13px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>{c.done ? "Review" : "Set up"}</button>
              </div>
            ))}
          </div>
        )}
        {tab === "business" && <BusinessPanel boot={boot} onToast={onToast} onReload={onReload} />}
        {tab === "team" && <TeamPanel boot={boot} roles={roles} onInvite={onInvite} onToggleStaff={onToggleStaff} onPerm={onPerm} />}
        {tab === "categories" && <CategoriesPanel boot={boot} onToast={onToast} onReload={onReload} />}
        {tab === "sources" && <SourcesPanel boot={boot} onToast={onToast} onReload={onReload} onImport={() => setTab("import")} />}
        {tab === "rules" && <RulesPanel boot={boot} testDone={testDone} onTestDone={() => setTestDone(true)} onToast={onToast} onReload={onReload} />}
        {tab === "import" && <ImportWizard boot={boot} onToast={onToast} onGoLeads={() => onGo("leads")} />}
        {tab === "capture" && <CapturePanel boot={boot} onToast={onToast} onReload={onReload} />}
        {tab === "integrations" && <IntegrationsPanel onToast={onToast} />}
      </div>
    </div>
  );
}

function BusinessPanel({ boot, onToast, onReload }: { boot: SetupBoot; onToast: (msg: string, icon?: string, color?: string) => void; onReload: () => Promise<unknown> }) {
  const [name, setName] = useState(boot.org.name || "");
  const [type, setType] = useState(boot.org.businessType || "multi");
  const [tz, setTz] = useState(boot.org.timezone || "America/Chicago");
  const [currency, setCurrency] = useState(boot.org.currency || "USD");
  async function save(patch: Record<string, string>) {
    try {
      await api("/api/settings", { method: "PATCH", body: JSON.stringify(patch) });
      await onReload();
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    }
  }
  return (
    <form
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        void save({ name, businessType: type, timezone: tz, currency });
      }}
      style={{ ...card, padding: 24, width: "100%" }}
    >
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Business profile</div>
      <div style={{ fontSize: 12, color: "var(--fg-3)", marginBottom: 22 }}>This is how your workspace is labeled across Cadence. Terminology is configurable — the CRM is not tied to any single industry.</div>
      <div className="cd-setup-business" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Business name</label>
          <input autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => void save({ name })} style={inp} />
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Business type</label>
          <select value={type} onChange={(e) => { setType(e.target.value); void save({ businessType: e.target.value }); }} style={{ ...inp, cursor: "pointer" }}>
            {Array.from(new Set([type, "multi", "Dental", "Medical", "Healthcare", "Mental Health", "Spa", "Beauty", "Legal", "Home Services", "Real Estate", "Marketing Agency", "Consulting", "Other"].filter(Boolean))).map((t) => (
              <option key={t} value={t}>{t === "multi" ? "Multi-vertical" : t}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Timezone</label>
          <select value={tz} onChange={(e) => { setTz(e.target.value); void save({ timezone: e.target.value }); }} style={{ ...inp, cursor: "pointer" }}>
            {Array.from(new Set([tz, "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Toronto", "Europe/London", "Europe/Berlin", "Asia/Dhaka", "Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Australia/Sydney", "UTC"].filter(Boolean))).map((z) => (
              <option key={z} value={z}>{z.replace(/_/g, " ")}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Currency</label>
          <select value={currency} onChange={(e) => { setCurrency(e.target.value); void save({ currency: e.target.value }); }} style={{ ...inp, cursor: "pointer" }}>
            {Array.from(new Set([currency, "USD", "EUR", "GBP", "CAD", "AUD", "BDT", "INR", "AED"].filter(Boolean))).map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
    </form>
  );
}

function TeamPanel({ boot, roles, onInvite, onToggleStaff, onPerm }: {
  boot: SetupBoot;
  roles: RoleMatrix | null;
  onInvite: () => void;
  onToggleStaff: (id: string, action: "activate" | "deactivate") => void;
  onPerm: (roleId: string, permissionKey: string, enabled: boolean) => void;
}) {
  const cols = roles?.roles.map((r) => r.name) || ["Owner", "Manager", "Agent", "Viewer"];
  return (
    <>
      <div style={{ ...card, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>Team members</span>
          <button type="button" onClick={onInvite} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>+ Invite</button>
        </div>
        {boot.staff.map((s) => {
          const active = s.status === "active";
          return (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 16px", borderBottom: "1px solid var(--border)", opacity: active ? 1 : 0.5 }}>
              <span style={{ width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: s.color }}>{initials(s.name)}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{s.name}</div>
                <div style={{ fontSize: 11, color: "var(--fg-3)" }}>{s.email}</div>
              </div>
              <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: "var(--surface-3)", color: "var(--fg-2)" }}>{s.role}</span>
              <span style={{ fontSize: 11, color: "var(--fg-3)", fontFamily: MONO, width: 70, textAlign: "right" }}>{s.leads} leads</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: active ? "var(--st-converted)" : "var(--fg-3)" }}>
                <span style={{ width: 7, height: 7, borderRadius: "50%", background: active ? "var(--st-converted)" : "var(--fg-3)" }} />
                {active ? "Active" : "Removed"}
              </span>
              {s.roleKey !== "owner" && active ? (
                <button type="button" title="Remove member" onClick={() => onToggleStaff(s.id, "deactivate")} style={{ border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 4 }}>
                  <i className="ph ph-user-minus" style={{ fontSize: 15 }} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", fontWeight: 600, fontSize: 13.5 }}>What each role can access</div>
        <div className="cd-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 600 }}>
            <thead>
              <tr style={{ background: "var(--surface-2)" }}>
                <th style={{ textAlign: "left", padding: "10px 16px", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)" }}>Permission</th>
                {cols.map((r) => <th key={r} style={{ padding: "10px 12px", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)", textAlign: "center" }}>{r}</th>)}
              </tr>
            </thead>
            <tbody>
              {(roles?.matrix || []).map((g) => (
                <Fragment key={g.group}>
                  <tr style={{ background: "var(--surface-2)" }}><td colSpan={(roles?.roles.length || 4) + 1} style={{ padding: "7px 16px", fontSize: 10.5, fontWeight: 700, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-2)" }}>{g.group}</td></tr>
                  {g.perms.map((p) => (
                    <tr key={p.key} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px 16px", fontFamily: MONO, fontSize: 11.5, color: "var(--fg-2)" }}>{p.key}</td>
                      {p.cells.map((c, i) => {
                        const role = roles?.roles[i];
                        const locked = role?.key === "owner";
                        return (
                          <td key={i} style={{ textAlign: "center", padding: 8 }}>
                            <button type="button" disabled={locked} onClick={() => role && onPerm(role.id, p.key, !c)} style={{ border: "none", background: "none", cursor: locked ? "default" : "pointer" }}>
                              <i className={c ? "ph-bold ph-check" : "ph ph-minus"} style={{ color: c ? "var(--st-converted)" : "var(--fg-3)", fontSize: 15 }} />
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function CategoriesPanel({ boot, onToast, onReload }: { boot: SetupBoot; onToast: (msg: string, icon?: string, color?: string) => void; onReload: () => Promise<unknown> }) {
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#0ea5e9");
  const [newStaff, setNewStaff] = useState("");
  const staffOpts = [{ id: "", name: "Unassigned" }, ...boot.staff.filter((s) => s.status === "active").map((s) => ({ id: s.id, name: s.name }))];
  async function saveCat(c: SetupBoot["categories"][0], patch: Partial<SetupBoot["categories"][0]>) {
    try {
      await api("/api/settings", { method: "POST", body: JSON.stringify({ kind: "category", id: c.id, name: patch.name ?? c.name, color: patch.color ?? c.color, defaultAssigneeId: patch.defaultAssigneeId === undefined ? c.defaultAssigneeId : patch.defaultAssigneeId, active: patch.active ?? c.active }) });
      await onReload();
    } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
  }
  async function move(id: string, dir: -1 | 1) {
    const ids = boot.categories.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const next = ids.slice();
    [next[i], next[j]] = [next[j], next[i]];
    try {
      await api("/api/settings", { method: "PUT", body: JSON.stringify({ reorderIds: next }) });
      await onReload();
    } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
  }
  return (
    <div style={{ ...card, overflow: "hidden" }}>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>Lead categories</span>
        <div style={{ fontSize: 11.5, color: "var(--fg-3)", marginTop: 2 }}>The services or inquiry types you offer. Reorder, recolor, set a default owner, or deactivate — nothing is hard-coded.</div>
      </div>
      {boot.categories.map((c) => (
        <div key={`${c.id}-${c.name}-${c.color}-${c.defaultAssigneeId || ""}-${c.active}`} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 16px", borderBottom: "1px solid var(--border)", opacity: c.active ? 1 : 0.55 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <button type="button" title="Move up" onClick={() => void move(c.id, -1)} style={{ border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 0, height: 13 }}><i className="ph-bold ph-caret-up" style={{ fontSize: 11 }} /></button>
            <button type="button" title="Move down" onClick={() => void move(c.id, 1)} style={{ border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 0, height: 13 }}><i className="ph-bold ph-caret-down" style={{ fontSize: 11 }} /></button>
          </div>
          <input type="color" defaultValue={c.color} title="Category color" onChange={(e) => void saveCat(c, { color: e.target.value })} style={{ width: 26, height: 26, border: "1px solid var(--border)", borderRadius: 6, background: "none", cursor: "pointer", padding: 0, flexShrink: 0 }} />
          <input defaultValue={c.name} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== c.name) void saveCat(c, { name: e.target.value.trim() }); }} style={{ flex: 1, minWidth: 0, padding: "7px 9px", border: "1px solid transparent", borderRadius: 7, background: "transparent", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600 }} />
          <select value={c.defaultAssigneeId || ""} onChange={(e) => void saveCat(c, { defaultAssigneeId: e.target.value || null })} title="Default assignee" style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 7, background: "var(--surface-2)", color: "var(--fg-2)", fontFamily: "inherit", fontSize: 11.5, cursor: "pointer", maxWidth: 130 }}>
            {staffOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <span style={{ fontSize: 10.5, color: "var(--fg-3)", fontFamily: MONO, width: 52, textAlign: "right" }}>{c.count || 0} leads</span>
          <button type="button" title="Active" onClick={() => void saveCat(c, { active: !c.active })} style={{ width: 36, height: 21, borderRadius: 20, border: "none", cursor: "pointer", position: "relative", background: c.active ? "var(--st-converted)" : "var(--border-2)", flexShrink: 0 }}>
            <span style={{ position: "absolute", top: 2, left: c.active ? 18 : 2, width: 17, height: 17, borderRadius: "50%", background: "#fff", transition: ".15s" }} />
          </button>
          <button type="button" title="Delete" onClick={async () => {
            try {
              const r = await api<{ deactivated?: boolean }>("/api/settings", { method: "PUT", body: JSON.stringify({ id: c.id, kind: "category", remove: true }) });
              onToast(r.deactivated ? "Category is in use — deactivated instead" : "Category deleted");
              await onReload();
            } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
          }} style={{ border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 4 }}><i className="ph ph-trash" style={{ fontSize: 15 }} /></button>
        </div>
      ))}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: "var(--surface-2)" }}>
        <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} style={{ width: 26, height: 26, border: "1px solid var(--border)", borderRadius: 6, background: "none", cursor: "pointer", padding: 0, flexShrink: 0 }} />
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New category name…" style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5 }} />
        <select value={newStaff} onChange={(e) => setNewStaff(e.target.value)} style={{ padding: 8, border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontFamily: "inherit", fontSize: 11.5, cursor: "pointer" }}>
          {staffOpts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <button type="button" onClick={async () => {
          if (!newName.trim()) return;
          try {
            await api("/api/settings", { method: "POST", body: JSON.stringify({ kind: "category", name: newName.trim(), color: newColor, defaultAssigneeId: newStaff || null }) });
            setNewName("");
            await onReload();
            onToast("Category added");
          } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
        }} style={{ padding: "8px 15px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}><i className="ph-bold ph-plus" /> Add</button>
      </div>
    </div>
  );
}

function sourceKind(s: { name: string; type?: string }) {
  const n = s.name.toLowerCase();
  const t = (s.type || "").toLowerCase();
  if (n.includes("wordpress") || t === "wordpress") return "wordpress";
  if (n.includes("website") || t === "website") return "website";
  if (n.includes("facebook")) return "facebook";
  if (n.includes("instagram")) return "instagram";
  if (n.includes("google ads")) return "google_ads";
  if (n.includes("google business") || t === "directory") return "google_business";
  if (t === "api" || n === "api") return "api";
  if (t === "webhook" || n === "webhook") return "webhook";
  if (t === "import" || n.includes("csv")) return "csv";
  if (t === "manual" || n.includes("manual")) return "manual";
  if (t === "referral" || n.includes("referral")) return "referral";
  if (t === "organic") return "organic";
  return "other";
}

function oauthProvider(kind: string): "meta" | "google" | null {
  if (kind === "facebook" || kind === "instagram") return "meta";
  if (kind === "google_ads" || kind === "google_business") return "google";
  return null;
}

type OauthBoot = {
  meta: boolean;
  google: boolean;
  connections: { id: string; provider: string; sourceId: string | null; accountName: string; pageName: string; status: string }[];
};

const SOURCE_META: Record<string, { icon: string; blurb: string; needsPipe: boolean }> = {
  wordpress: { icon: "ph-wordpress-logo", blurb: "A form on your WordPress site sends the lead here.", needsPipe: true },
  website: { icon: "ph-globe", blurb: "A contact form on your website sends the lead here.", needsPipe: true },
  facebook: { icon: "ph-facebook-logo", blurb: "Sign in with Facebook. Cadence uses the app already on the server — you do not paste keys.", needsPipe: true },
  instagram: { icon: "ph-instagram-logo", blurb: "Sign in with Facebook (Instagram Lead Ads). Same click-connect as Facebook.", needsPipe: true },
  google_ads: { icon: "ph-megaphone", blurb: "Sign in with Google. Cadence uses the Google app already on the server.", needsPipe: true },
  google_business: { icon: "ph-storefront", blurb: "Sign in with Google to link this Business Profile account.", needsPipe: true },
  api: { icon: "ph-plugs-connected", blurb: "Another system sends leads here. Give these details to the person who built that system.", needsPipe: true },
  webhook: { icon: "ph-lightning", blurb: "A tool (Zapier, Make, or similar) sends leads here automatically.", needsPipe: true },
  csv: { icon: "ph-upload-simple", blurb: "You upload a spreadsheet of existing contacts.", needsPipe: false },
  manual: { icon: "ph-keyboard", blurb: "Your team types the lead in with New Lead. Nothing to connect.", needsPipe: false },
  referral: { icon: "ph-handshake", blurb: "When someone is referred, pick Referral as the source. Nothing to connect.", needsPipe: false },
  organic: { icon: "ph-magnifying-glass", blurb: "When a website lead came from Google search, pick Organic Search. Nothing extra to install.", needsPipe: false },
  other: { icon: "ph-broadcast", blurb: "Leads from this channel are sent to Cadence with the details below.", needsPipe: true },
};

export function IntegrationsPanel({ onToast }: { onToast: (msg: string, icon?: string, color?: string) => void }) {
  const [cfg, setCfg] = useState<{
    webhookUrl: string;
    environmentWebhookUrl: string;
    ingestUrl: string;
    dashboardKey: string;
    hubToken: string;
    orgId: string;
    notifyEmail: string;
    resolvedOrganizationId: string;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<NonNullable<typeof cfg>>("/api/integrations")
      .then(setCfg)
      .catch((e) => setErr((e as Error).message || "Could not load integrations"));
  }, []);

  if (err) {
    return (
      <div style={{ ...card, padding: 22 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>API & Integrations</div>
        <p style={{ fontSize: 13, color: "var(--st-overdue)", marginTop: 10 }}>{err}</p>
      </div>
    );
  }
  if (!cfg) {
    return (
      <div style={{ ...card, padding: 22, color: "var(--fg-3)", fontSize: 13 }}>Loading connection details…</div>
    );
  }

  const rows: { label: string; hint: string; value: string; env?: string }[] = [
    {
      label: "Lead Dashboard Webhook URL",
      hint: "Central Hub and WordPress POST leads here.",
      value: cfg.webhookUrl,
    },
    {
      label: "Dashboard API Key",
      hint: "Send as Authorization: Bearer … or x-api-key.",
      value: cfg.dashboardKey,
      env: "EVONICX_LEAD_DASHBOARD_KEY",
    },
    {
      label: "Central Hub Token",
      hint: "Paste into the Central Hub .env as EVONICX_SITE_TOKENS.",
      value: cfg.hubToken,
      env: "EVONICX_SITE_TOKENS",
    },
    {
      label: "Organization ID",
      hint: "Hub uses this to target the Cadence workspace.",
      value: cfg.orgId,
      env: "EVONICX_DEFAULT_ORG_ID",
    },
    {
      label: "Notification Email",
      hint: "Ops inbox for hub/plugin alerts.",
      value: cfg.notifyEmail,
      env: "EVONICX_NOTIFY_EMAIL",
    },
  ];

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ ...card, padding: 22 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, background: "color-mix(in oklab,var(--primary) 14%,transparent)", color: "var(--primary)", display: "grid", placeItems: "center" }}>
            <i className="ph-bold ph-plugs-connected" style={{ fontSize: 18 }} />
          </span>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>API & Integrations</div>
            <div style={{ fontSize: 12.5, color: "var(--fg-3)" }}>Copy these values into the Central Hub .env and the WordPress plugin settings.</div>
          </div>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.65, marginTop: 10, padding: "12px 14px", background: "var(--surface-2)", borderRadius: 10, border: "1px solid var(--border)" }}>
          <strong style={{ color: "var(--fg)" }}>How to connect.</strong> 1) Copy the webhook URL and dashboard API key into the Central Hub. 2) Paste the same URL and key into the WordPress plugin (Settings → Cadence Leads). 3) Copy the hub token, organization ID, and notification email into the Hub <span style={{ fontFamily: MONO, fontSize: 11 }}>.env</span>. Leads posted to the webhook appear on the Leads page.
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 12 }}>
        {rows.map((row) => (
          <div key={row.label} style={{ ...card, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "var(--fg-3)", textTransform: "uppercase", letterSpacing: ".04em" }}>{row.label}</div>
            {row.env ? <div style={{ fontFamily: MONO, fontSize: 10.5, color: "var(--primary)", marginTop: 4 }}>{row.env}</div> : null}
            <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 6, lineHeight: 1.45 }}>{row.hint}</div>
            <CopyRow value={row.value} label={row.label} onToast={onToast} />
            {!row.value ? <div style={{ fontSize: 11, color: "var(--st-overdue)", marginTop: 6 }}>Not set — add this variable on the server and restart Cadence.</div> : null}
          </div>
        ))}
      </div>
      {cfg.environmentWebhookUrl && cfg.environmentWebhookUrl !== cfg.webhookUrl ? (
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--fg-3)", textTransform: "uppercase", letterSpacing: ".04em" }}>This environment webhook</div>
          <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 6 }}>Use this URL when testing locally instead of the live host.</div>
          <CopyRow value={cfg.environmentWebhookUrl} label="Environment webhook" onToast={onToast} />
        </div>
      ) : null}
      <div style={{ ...card, padding: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--fg-3)", textTransform: "uppercase", letterSpacing: ".04em" }}>Per-site ingest URL</div>
        <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 6 }}>WordPress can also POST to the site-specific ingest endpoint with that website’s API key (Capture tab).</div>
        <CopyRow value={cfg.ingestUrl} label="Ingest URL" onToast={onToast} />
      </div>
      {cfg.resolvedOrganizationId && cfg.resolvedOrganizationId !== cfg.orgId ? (
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--fg-3)", textTransform: "uppercase", letterSpacing: ".04em" }}>Signed-in organization ID</div>
          <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 6 }}>
            <span style={{ fontFamily: MONO, fontSize: 11 }}>EVONICX_DEFAULT_ORG_ID</span> does not match this workspace yet. Hub leads fall back here until you set the env to this ID.
          </div>
          <CopyRow value={cfg.resolvedOrganizationId} label="Workspace organization ID" onToast={onToast} />
        </div>
      ) : null}
    </div>
  );
}

function CopyRow({ value, label, onToast }: { value: string; label: string; onToast: (msg: string) => void }) {
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
      <input readOnly value={value} style={{ ...inp, marginTop: 0, fontFamily: MONO, fontSize: 11 }} />
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          onToast(`${label} copied`);
        } catch {
          onToast("Copy failed — select the text instead");
        }
      }} style={{ padding: "7px 11px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>Copy</button>
    </div>
  );
}

function SourcesPanel({ boot, onToast, onReload, onImport }: {
  boot: SetupBoot;
  onToast: (msg: string, icon?: string, color?: string) => void;
  onReload: () => Promise<unknown>;
  onImport: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [domain, setDomain] = useState("");
  const [newName, setNewName] = useState("");
  const [defaultUrl, setDefaultUrl] = useState("");
  const [oauth, setOauth] = useState<OauthBoot | null>(null);
  const sites = boot.websites || [];

  useEffect(() => {
    api<{ ingestUrl: string }>("/api/websites").then((r) => setDefaultUrl(r.ingestUrl)).catch(() => {});
    api<OauthBoot>("/api/oauth").then(setOauth).catch(() => setOauth({ meta: false, google: false, connections: [] }));
  }, []);

  async function connect(s: SetupBoot["sources"][0]) {
    const kind = sourceKind(s);
    if (kind === "csv") {
      onImport();
      return;
    }
    if (kind === "manual" || kind === "referral" || kind === "organic") {
      setOpenId(s.id);
      return;
    }
    const provider = oauthProvider(kind);
    if (provider) {
      setBusyId(s.id);
      try {
        const status = oauth || (await api<OauthBoot>("/api/oauth"));
        if (!oauth) setOauth(status);
        const ready = provider === "meta" ? status.meta : status.google;
        if (!ready) {
          setOpenId(s.id);
          onToast("The Cadence host still needs to add the Facebook/Google app on the server. You never paste keys yourself.", "ph ph-warning", "var(--st-overdue)");
          return;
        }
        window.location.href = `/api/oauth/start?provider=${provider}&sourceId=${encodeURIComponent(s.id)}`;
      } catch (e) {
        onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
      } finally {
        setBusyId(null);
      }
      return;
    }
    if (kind === "website") {
      const mappedSite = (boot.websites || []).some((w) => w.sourceId === s.id);
      if (!mappedSite && openId !== s.id) {
        setOpenId(s.id);
        return;
      }
    }
    setBusyId(s.id);
    try {
      const r = await api<{ mode: string; created?: boolean; ingestUrl?: string; websiteId?: string; apiKey?: string | null }>("/api/setup-center", {
        method: "POST",
        body: JSON.stringify({ action: "connect-source", sourceId: s.id, domain: kind === "website" ? domain : undefined }),
      });
      if (r.ingestUrl) setUrls((m) => ({ ...m, [s.id]: r.ingestUrl! }));
      if (r.apiKey) setKeys((m) => ({ ...m, [s.id]: r.apiKey! }));
      await onReload();
      setOpenId(s.id);
      onToast(r.created ? `${s.name} is ready — finish the last clicks below` : `${s.name} is connected`);
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    } finally {
      setBusyId(null);
    }
  }

  async function disconnectOauthRow(s: SetupBoot["sources"][0]) {
    const kind = sourceKind(s);
    const provider = oauthProvider(kind);
    if (!provider) return;
    setBusyId(s.id);
    try {
      await api("/api/oauth", { method: "POST", body: JSON.stringify({ action: "disconnect", provider, sourceId: s.id }) });
      setOauth((cur) => (cur ? { ...cur, connections: cur.connections.filter((c) => c.sourceId !== s.id) } : cur));
      onToast(`${s.name} disconnected`);
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    } finally {
      setBusyId(null);
    }
  }

  async function newKey(s: SetupBoot["sources"][0]) {
    const site = sites.find((w) => w.sourceId === s.id);
    if (!site) return;
    try {
      const r = await api<{ apiKey: string }>(`/api/websites/${site.id}`, { method: "PATCH", body: JSON.stringify({ rotateKey: true }) });
      setKeys((m) => ({ ...m, [s.id]: r.apiKey }));
      onToast("New key created — paste it where you connected this source");
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    }
  }

  return (
    <div style={{ ...card, overflow: "hidden" }}>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>Connect where leads come from</span>
        <div style={{ fontSize: 12, color: "var(--fg-3)", marginTop: 4, lineHeight: 1.5 }}>Facebook, Instagram, and Google: click Connect and sign in — like Google login. The app keys live on the Cadence server, not in your account. WordPress and website forms still use the plugin or a one-time paste for that site.</div>
      </div>
      {boot.sources.map((s) => {
        const kind = sourceKind(s);
        const meta = SOURCE_META[kind];
        const mapped = sites.some((w) => w.sourceId === s.id);
        const provider = oauthProvider(kind);
        const oauthRow = (oauth?.connections || []).find((c) => c.sourceId === s.id && c.status === "connected");
        const connected = provider ? Boolean(oauthRow) : meta.needsPipe ? mapped : true;
        const open = openId === s.id;
        const url = urls[s.id] || (mapped ? defaultUrl : "");
        const key = keys[s.id];
        const platformReady = provider === "meta" ? Boolean(oauth?.meta) : provider === "google" ? Boolean(oauth?.google) : true;
        return (
          <div key={s.id} style={{ borderBottom: "1px solid var(--border)", opacity: s.active === false ? 0.55 : 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px" }}>
              <i className={`ph ${meta.icon}`} style={{ fontSize: 20, color: "var(--primary)", width: 22, flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name}</div>
                <div style={{ fontSize: 11.5, color: "var(--fg-3)" }}>{meta.blurb}</div>
              </div>
              <span style={{ fontSize: 10.5, fontWeight: 600, padding: "3px 8px", borderRadius: 20, background: connected ? "color-mix(in oklab,var(--st-converted) 16%,transparent)" : "var(--surface-3)", color: connected ? "var(--st-converted)" : "var(--fg-3)" }}>{connected ? (meta.needsPipe ? "Connected" : "Ready") : "Not connected"}</span>
              <span style={{ fontSize: 10.5, color: "var(--fg-3)", fontFamily: MONO, width: 52, textAlign: "right" }}>{s.count || 0}</span>
              <button type="button" disabled={busyId === s.id} onClick={() => void (open && connected && kind !== "csv" ? setOpenId(null) : connect(s))} style={{ padding: "7px 12px", border: "none", borderRadius: 8, background: connected && kind !== "csv" ? "var(--surface-2)" : "var(--primary)", color: connected && kind !== "csv" ? "var(--fg)" : "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>
                {busyId === s.id ? "Connecting…" : kind === "csv" ? "Upload spreadsheet" : connected ? (open ? "Hide" : "Manage") : "Connect"}
              </button>
            </div>
            {open && (
              <div style={{ padding: "0 16px 16px 50px" }}>
                {kind === "website" && !mapped && (
                  <div style={{ marginBottom: 12, maxWidth: 360 }}>
                    <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Website address (optional)</label>
                    <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yoursite.com" style={inp} />
                    <button type="button" disabled={busyId === s.id} onClick={() => void connect(s)} style={{ marginTop: 10, padding: "8px 13px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Connect this website</button>
                  </div>
                )}
                {kind === "wordpress" && (
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.7 }}>
                    <li>Download the Cadence plugin and install it on WordPress (Plugins → Upload).</li>
                    <li>Open <strong>Settings → Cadence Leads</strong>.</li>
                    <li>Paste the address and secret key below, then Save.</li>
                    <li>After you save, any public form on that WordPress site — any builder, page, or pop-up — sends leads here. Login, search, and checkout are ignored.</li>
                  </ol>
                )}
                {kind === "website" && (
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.7 }}>
                    <li>Click Connect if you have not already.</li>
                    <li>Send the address and key to the person who built the site form — they paste them once.</li>
                    <li>After that, every form submit becomes a lead. You do not touch code again.</li>
                  </ol>
                )}
                {(kind === "facebook" || kind === "instagram") && (
                  platformReady ? (
                    <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.7 }}>
                      <li>Click Connect. Facebook opens — same idea as Sign in with Google.</li>
                      <li>Approve the Page that runs your lead ads.</li>
                      <li>Done. New Lead Ads land in Cadence. You never paste an API key.</li>
                    </ol>
                  ) : (
                    <div style={{ fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.6 }}>Facebook is not on this Cadence server yet. The host adds the Facebook app once in the server environment. After that, every workspace only clicks Connect.</div>
                  )
                )}
                {(kind === "google_ads" || kind === "google_business") && (
                  platformReady ? (
                    <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.7 }}>
                      <li>Click Connect. Google’s sign-in window opens.</li>
                      <li>Choose the Google account for this source.</li>
                      <li>Done. The Google app already lives on the Cadence server — you do not paste client IDs or secrets.</li>
                    </ol>
                  ) : (
                    <div style={{ fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.6 }}>Google is not on this Cadence server yet. The host adds the Google app once in the server environment. After that, every workspace only clicks Connect.</div>
                  )
                )}
                {oauthRow && (
                  <div style={{ marginTop: 12, fontSize: 12.5, color: "var(--fg-2)" }}>
                    Linked as <strong>{oauthRow.pageName || oauthRow.accountName || "connected account"}</strong>
                    <button type="button" disabled={busyId === s.id} onClick={() => void disconnectOauthRow(s)} style={{ marginLeft: 10, padding: "6px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Disconnect</button>
                  </div>
                )}
                {(kind === "api" || kind === "webhook" || kind === "other") && (
                  <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.7 }}>
                    <li>Click Connect.</li>
                    <li>Copy the address and key.</li>
                    <li>Give them to the person or tool that will send leads (Zapier, Make, or your developer). Ask them to send name, email, phone, and message.</li>
                  </ol>
                )}
                {kind === "manual" && <div style={{ fontSize: 12.5, color: "var(--fg-2)" }}>No connection. Click <strong>+ New Lead</strong> at the top of Cadence and choose Manual Entry as the source.</div>}
                {kind === "referral" && <div style={{ fontSize: 12.5, color: "var(--fg-2)" }}>No connection. When you add or import a referred person, choose Referral as the source so reports stay accurate.</div>}
                {kind === "organic" && <div style={{ fontSize: 12.5, color: "var(--fg-2)" }}>No extra app. Connect Website Form or WordPress once. When a visitor came from Google search, choose Organic Search on that lead (or send source name Organic Search from the form).</div>}
                {kind === "wordpress" && (
                  <a href="/cadence-leads.zip" download style={{ display: "inline-block", marginTop: 12, padding: "8px 13px", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, textDecoration: "none" }}>1. Download WordPress plugin</a>
                )}
                {meta.needsPipe && url && !provider && (
                  <div style={{ marginTop: 14, maxWidth: 560 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Address to paste</div>
                    <CopyRow value={url} label="Address" onToast={(m) => onToast(m)} />
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)", marginTop: 10 }}>Secret key</div>
                    {key ? <CopyRow value={key} label="Key" onToast={(m) => onToast(m)} /> : (
                      <div style={{ fontSize: 12, color: "var(--fg-3)", marginTop: 6 }}>
                        The key is shown only the first time. Need it again?{" "}
                        <button type="button" onClick={() => void newKey(s)} style={{ border: "none", background: "none", color: "var(--primary)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", fontSize: 12, padding: 0 }}>Make a new key</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", background: "var(--surface-2)" }}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Another source name…" style={{ flex: 1, padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5 }} />
        <button type="button" onClick={async () => {
          if (!newName.trim()) return;
          try {
            await api("/api/settings", { method: "POST", body: JSON.stringify({ kind: "source", name: newName.trim(), type: "other", description: "Custom source" }) });
            setNewName("");
            await onReload();
            onToast("Source added — click Connect");
          } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
        }} style={{ padding: "8px 15px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Add source</button>
      </div>
    </div>
  );
}

function CapturePanel({ boot, onToast, onReload, compact }: {
  boot: SetupBoot;
  onToast: (msg: string, icon?: string, color?: string) => void;
  onReload: () => Promise<unknown>;
  compact?: boolean;
}) {
  const sources = boot.sources.filter((s) => s.active !== false);
  const sites = boot.websites || [];
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [formName, setFormName] = useState("Contact form");
  const [sourceId, setSourceId] = useState(sources[0]?.id || "");
  const [ingestUrl, setIngestUrl] = useState("");
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ ingestUrl: string }>("/api/websites").then((r) => setIngestUrl(r.ingestUrl)).catch(() => {});
  }, []);

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied`);
    } catch {
      onToast("Copy failed — select the text instead", "ph ph-warning", "var(--st-overdue)");
    }
  }

  return (
    <div style={{ ...card, padding: 20, width: "100%", marginTop: compact ? 16 : 0 }}>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Connect a website to a source</div>
      <div style={{ fontSize: 12, color: "var(--fg-3)", marginBottom: 16, lineHeight: 1.6 }}>
        <strong>Source</strong> is the campaign or channel (Google Ads, Referral, Facebook). <strong>Capture</strong> is the form that delivers the lead. Pick which source each website should stamp on new leads. If the form also sends a <span style={{ fontFamily: MONO, fontSize: 11 }}>source</span> field, that name wins.
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
        <a href="/cadence-leads.zip" download style={{ padding: "8px 13px", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, textDecoration: "none" }}>Download WordPress plugin</a>
        <span style={{ fontSize: 12, color: "var(--fg-2)", alignSelf: "center" }}>Install on the site → Settings → Cadence Leads → paste this URL and key.</span>
      </div>
      <div className="cd-setup-business" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr 140px auto", gap: 10, alignItems: "end", marginBottom: 18 }}>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Website name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Main website" style={inp} />
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Domain</label>
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yoursite.com" style={inp} />
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Form name</label>
          <input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Contact form" style={inp} />
        </div>
        <div>
          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Lead source</label>
          <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} style={{ ...inp, cursor: "pointer" }}>
            <option value="">Choose source</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <button type="button" disabled={busy || !name.trim() || !sourceId} onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ id: string; apiKey: string; ingestUrl: string }>("/api/websites", { method: "POST", body: JSON.stringify({ name: name.trim(), domain, formName, sourceId }) });
            setRevealed((m) => ({ ...m, [r.id]: r.apiKey }));
            if (r.ingestUrl) setIngestUrl(r.ingestUrl);
            setName("");
            setDomain("");
            await onReload();
            onToast("Website connected to source");
          } catch (e) {
            onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
          } finally {
            setBusy(false);
          }
        }} style={{ padding: "9px 14px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", height: 38 }}>Connect</button>
      </div>
      {sites.length === 0 ? (
        <div style={{ fontSize: 12.5, color: "var(--fg-3)", padding: "12px 0" }}>No websites connected yet. Add a source above, then connect the form here.</div>
      ) : sites.map((s) => (
        <div key={s.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 14, marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <i className="ph ph-globe" style={{ color: "var(--primary)" }} />
            <div style={{ flex: 1, minWidth: 140 }}>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name || "Website"}</div>
              <div style={{ fontSize: 11, color: "var(--fg-3)" }}>{s.domain === "*" || !s.domain ? "Any domain" : s.domain}{(s.forms || []).length ? ` · ${(s.forms || []).map((f) => f.name).join(", ")}` : ""}</div>
            </div>
            <label style={{ fontSize: 11.5, color: "var(--fg-2)", display: "flex", alignItems: "center", gap: 8 }}>
              Source
              <select value={s.sourceId || ""} onChange={async (e) => {
                try {
                  await api(`/api/websites/${s.id}`, { method: "PATCH", body: JSON.stringify({ sourceId: e.target.value || null }) });
                  await onReload();
                  onToast("Source updated");
                } catch (err) {
                  onToast((err as Error).message, "ph ph-warning", "var(--st-overdue)");
                }
              }} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 7, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12, cursor: "pointer" }}>
                <option value="">Not set</option>
                {sources.map((src) => <option key={src.id} value={src.id}>{src.name}</option>)}
              </select>
            </label>
          </div>
          {ingestUrl ? (
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input readOnly value={ingestUrl} style={{ ...inp, marginTop: 0, fontFamily: MONO, fontSize: 11 }} />
              <button type="button" onClick={() => void copy(ingestUrl, "Address")} style={{ padding: "7px 11px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>Copy URL</button>
            </div>
          ) : null}
          {revealed[s.id] ? (
            <div style={{ display: "flex", gap: 8 }}>
              <input readOnly value={revealed[s.id]} style={{ ...inp, marginTop: 0, fontFamily: MONO, fontSize: 11 }} />
              <button type="button" onClick={() => void copy(revealed[s.id], "Key")} style={{ padding: "7px 11px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>Copy key</button>
            </div>
          ) : (
            <div style={{ fontSize: 11.5, color: "var(--fg-3)" }}>Secret key is shown only when you connect or rotate it. WordPress / custom site: POST name, email, phone, message to the URL with header <span style={{ fontFamily: MONO, fontSize: 10.5 }}>x-api-key</span>.</div>
          )}
        </div>
      ))}
    </div>
  );
}

function RulesPanel({ boot, testDone, onTestDone, onToast, onReload }: {
  boot: SetupBoot;
  testDone: boolean;
  onTestDone: () => void;
  onToast: (msg: string, icon?: string, color?: string) => void;
  onReload: () => Promise<unknown>;
}) {
  const cats = boot.categories.filter((c) => c.active);
  const sources = boot.sources.filter((s) => s.active !== false);
  const staff = boot.staff.filter((s) => s.status === "active");
  const [rfCat, setRfCat] = useState(cats[0]?.id || "");
  const [rfSource, setRfSource] = useState("");
  const [rfStaff, setRfStaff] = useState(staff[0]?.id || "");
  const explicit = boot.assignmentRules || [];
  const implicit = cats
    .filter((c) => c.defaultAssigneeId && !explicit.some((r) => r.categoryId === c.id && !r.sourceId))
    .map((c) => ({ id: `cat:${c.id}`, categoryId: c.id, sourceId: null as string | null, staffId: c.defaultAssigneeId!, implicit: true }));
  const rules = [...explicit.map((r) => ({ ...r, implicit: false })), ...implicit];

  return (
    <>
      <div style={{ ...card, padding: 18, marginBottom: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 3 }}>New assignment rule</div>
        <div style={{ fontSize: 11.5, color: "var(--fg-3)", marginBottom: 15 }}>Route incoming leads to the right person automatically. Rules are checked top priority: an exact category + source match wins, then category default, then fallback.</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 12.5 }}>
          <span style={{ color: "var(--fg-2)" }}>When category is</span>
          <select value={rfCat} onChange={(e) => setRfCat(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, cursor: "pointer" }}>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <span style={{ color: "var(--fg-2)" }}>and source is</span>
          <select value={rfSource} onChange={(e) => setRfSource(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, cursor: "pointer" }}>
            <option value="">Any source</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <span style={{ color: "var(--fg-2)" }}>assign to</span>
          <select value={rfStaff} onChange={(e) => setRfStaff(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, cursor: "pointer" }}>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button type="button" onClick={async () => {
            if (!rfCat || !rfStaff) return;
            try {
              await api("/api/setup-center", { method: "POST", body: JSON.stringify({ action: "add-rule", categoryId: rfCat, sourceId: rfSource || null, staffId: rfStaff }) });
              await onReload();
              onToast("Rule saved");
            } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
          }} style={{ padding: "8px 15px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Save Rule</button>
        </div>
      </div>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "13px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 13.5 }}>Active rules</span>
          <button type="button" onClick={async () => {
            try {
              await api("/api/setup-center", { method: "POST", body: JSON.stringify({ action: "test-lead" }) });
              onTestDone();
              await onReload();
              onToast("Test lead received, routed by rule, and added to the pipeline.");
            } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
          }} style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, padding: "7px 13px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontSize: 12, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
            <i className="ph ph-flask" style={{ color: "var(--st-appt)" }} />Send Test Lead
          </button>
        </div>
        {rules.map((r) => {
          const cat = boot.categories.find((c) => c.id === r.categoryId);
          const src = r.sourceId ? boot.sources.find((s) => s.id === r.sourceId) : null;
          const person = boot.staff.find((s) => s.id === r.staffId);
          if (!cat || !person) return null;
          return (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderBottom: "1px solid var(--border)" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600 }}><span style={{ width: 9, height: 9, borderRadius: 3, background: cat.color }} />{cat.name}</span>
              <span style={{ fontSize: 11.5, color: "var(--fg-3)" }}>·</span>
              <span style={{ fontSize: 11.5, color: "var(--fg-2)" }}>{src?.name || "Any source"}</span>
              <i className="ph ph-arrow-right" style={{ color: "var(--fg-3)" }} />
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 500 }}>
                <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 9, fontWeight: 600, background: person.color }}>{initials(person.name)}</span>
                {person.name}
              </span>
              <button type="button" title="Delete rule" onClick={async () => {
                try {
                  if (r.implicit) {
                    await api("/api/settings", { method: "POST", body: JSON.stringify({ kind: "category", id: cat.id, name: cat.name, color: cat.color, defaultAssigneeId: null }) });
                  } else {
                    await api("/api/setup-center", { method: "POST", body: JSON.stringify({ action: "delete-rule", id: r.id }) });
                  }
                  await onReload();
                } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
              }} style={{ marginLeft: "auto", border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 4 }}><i className="ph ph-trash" style={{ fontSize: 15 }} /></button>
            </div>
          );
        })}
        {testDone ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 16px", background: "color-mix(in oklab,var(--st-converted) 8%,transparent)", color: "var(--st-converted)", fontSize: 12, fontWeight: 500 }}>
            <i className="ph-fill ph-check-circle" />Test lead received, routed by rule, and added to the pipeline. Check the Leads list.
          </div>
        ) : null}
      </div>
    </>
  );
}

export function ImportWizard({ boot, onToast, onGoLeads }: {
  boot?: SetupBoot;
  onToast: (msg: string, icon?: string, color?: string) => void;
  onGoLeads?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState("leads.csv");
  const [headers, setHeaders] = useState<string[]>([]);
  const [sample, setSample] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [dupMode, setDupMode] = useState<"skip" | "create">("skip");
  const [defSource, setDefSource] = useState("");
  const [defCat, setDefCat] = useState("");
  const [defStaff, setDefStaff] = useState("auto");
  const [preview, setPreview] = useState<{
    rowCount: number; valid: number; errorCount: number; duplicateCount: number;
    rows: { num: number; name: string; contact: string; cat: string; status: string; note: string }[];
  } | null>(null);
  const [result, setResult] = useState<{ filename: string; createdCount: number; skippedCount: number; duplicateCount: number; failedCount: number; errorReport: string } | null>(null);
  const [jobs, setJobs] = useState<{ id: string; filename: string; createdCount: number; duplicateCount: number; failedCount: number; createdAt: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const loadJobs = useCallback(async () => {
    const r = await api<{ jobs: typeof jobs }>("/api/leads/import");
    setJobs(r.jobs);
  }, []);
  useEffect(() => { loadJobs().catch(() => {}); }, [loadJobs]);

  async function analyze(text: string, file: string) {
    setBusy(true);
    try {
      const r = await api<{ headers: string[]; suggested: Record<string, string>; filename: string; sample: string[][] }>("/api/leads/import", {
        method: "POST",
        body: JSON.stringify({ stage: "analyze", filename: file, csv: text }),
      });
      setCsv(text);
      setFilename(r.filename);
      setHeaders(r.headers);
      setSample(r.sample || []);
      setMapping(r.suggested);
      setStep(1);
    } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
    finally { setBusy(false); }
  }

  const steps = useMemo(() => ["Upload", "Map fields", "Review", "Done"].map((label, n) => ({
    label, n: n + 1,
    weightSel: step === n ? "600" : "500",
    color: step >= n ? "var(--primary)" : "var(--fg-3)",
    bg: step > n ? "var(--primary)" : step === n ? "var(--primary-soft)" : "var(--surface-2)",
    fg: step > n ? "#fff" : step === n ? "var(--primary)" : "var(--fg-3)",
  })), [step]);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 14 }}>
        {steps.map((s, i) => (
          <Fragment key={s.label}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 600, fontFamily: MONO, background: s.bg, color: s.fg }}>{s.n}</span>
              <span style={{ fontSize: 12, fontWeight: Number(s.weightSel) as 500 | 600, color: s.color }}>{s.label}</span>
            </div>
            {i < steps.length - 1 ? <span style={{ width: 20, height: 1, background: "var(--border)" }} /> : null}
          </Fragment>
        ))}
      </div>
      {step === 0 && (
        <div style={{ ...card, padding: 20 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Import leads from a file</div>
          <div style={{ fontSize: 12, color: "var(--fg-3)", marginBottom: 16 }}>Bring in leads from a spreadsheet, an old CRM export, or an ad platform. Upload a CSV, or paste the rows below. Owner & Admin only.</div>
          <label style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, padding: 26, border: "1.5px dashed var(--border-2)", borderRadius: 11, background: "var(--surface-2)", cursor: "pointer", textAlign: "center" }}>
            <i className="ph ph-file-csv" style={{ fontSize: 30, color: "var(--fg-3)" }} />
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Click to upload a CSV file</span>
            <span style={{ fontSize: 11, color: "var(--fg-3)" }}>CSV up to 5 MB · headers in the first row</span>
            <input type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              await analyze(await f.text(), f.name);
            }} />
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 0", color: "var(--fg-3)", fontSize: 11 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />or paste CSV text<div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>
          <textarea value={csv} onChange={(e) => setCsv(e.target.value)} rows={5} placeholder={"Full Name,Mobile,Email Address,Service,Lead Source\nJordan Blake,+1 415…,jordan@…,Dental Implants,Google Ads"} style={{ width: "100%", padding: "10px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontFamily: MONO, fontSize: 11.5, resize: "vertical", boxSizing: "border-box" }} />
          <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
            <button type="button" disabled={busy} onClick={() => { if (!csv.trim()) { onToast("Paste CSV text or load the sample", "ph ph-warning", "var(--st-overdue)"); return; } void analyze(csv, "pasted.csv"); }} style={{ padding: "9px 16px", border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Analyze file</button>
            <button type="button" disabled={busy} onClick={() => { setCsv(SAMPLE_CSV); void analyze(SAMPLE_CSV, "sample-leads.csv"); }} style={{ padding: "9px 16px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontWeight: 500, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}><i className="ph ph-sparkle" /> Load sample file</button>
          </div>
          {jobs.length > 0 && (
            <div style={{ marginTop: 22, borderTop: "1px solid var(--border)", paddingTop: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-3)", marginBottom: 8 }}>Import history</div>
              {jobs.map((h) => (
                <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: "1px solid var(--border)", fontSize: 12 }}>
                  <i className="ph ph-file-csv" style={{ color: "var(--fg-3)" }} />
                  <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>{h.filename}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)", fontFamily: MONO }}>{new Date(h.createdAt).toLocaleString()}</div></div>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: "var(--st-converted)" }}>+{h.createdCount}</span>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: "var(--st-followup)" }}>{h.duplicateCount} dup</span>
                  <span style={{ fontFamily: MONO, fontSize: 11, color: "var(--st-overdue)" }}>{h.failedCount} fail</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {step === 1 && (
        <div style={{ ...card, padding: 20 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>Map your columns</div>
          <div style={{ fontSize: 12, color: "var(--fg-3)", marginBottom: 16 }}>We matched your file&apos;s columns to Cadence fields. Adjust any that look wrong — no code needed. <span style={{ fontFamily: MONO, color: "var(--fg-2)" }}>{filename}</span></div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", gap: "10px 14px", alignItems: "center", maxWidth: 620 }}>
            {headers.map((h, i) => (
              <Fragment key={h}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{h}</div>
                  <div style={{ fontSize: 10.5, color: "var(--fg-3)", fontFamily: MONO, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>e.g. {(sample[0] || [])[i] || "—"}</div>
                </div>
                <i className="ph ph-arrow-right" style={{ color: "var(--fg-3)" }} />
                <select value={mapping[h] || "skip"} onChange={(e) => setMapping((m) => ({ ...m, [h]: e.target.value }))} style={{ padding: "8px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12, cursor: "pointer" }}>
                  {FIELD_OPTS.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                </select>
              </Fragment>
            ))}
          </div>
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-3)", marginBottom: 11 }}>Defaults & rules for this import</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, maxWidth: 620 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Lead source</label>
                <select value={defSource} onChange={(e) => setDefSource(e.target.value)} style={inp}>
                  <option value="">Use source from file</option>
                  {(boot?.sources || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Category</label>
                <select value={defCat} onChange={(e) => setDefCat(e.target.value)} style={inp}>
                  <option value="">Use category from file</option>
                  {(boot?.categories || []).filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>Assignment</label>
                <select value={defStaff} onChange={(e) => setDefStaff(e.target.value)} style={inp}>
                  <option value="auto">Auto (assignment rules)</option>
                  {(boot?.staff || []).filter((s) => s.status === "active").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" }}>If duplicate found</label>
                <select value={dupMode} onChange={(e) => setDupMode(e.target.value as "skip" | "create")} style={inp}>
                  <option value="skip">Skip duplicate</option>
                  <option value="create">Create new anyway</option>
                </select>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
            <button type="button" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const r = await api<NonNullable<typeof preview>>("/api/leads/import", { method: "POST", body: JSON.stringify({ stage: "preview", filename, csv, mapping }) });
                setPreview(r);
                setStep(2);
              } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
              finally { setBusy(false); }
            }} style={{ padding: "9px 18px", border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Preview & validate →</button>
            <button type="button" onClick={() => { setStep(0); setPreview(null); }} style={{ padding: "9px 16px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontWeight: 500, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Start over</button>
          </div>
        </div>
      )}
      {step === 2 && preview && (
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--border)" }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Review before importing</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, padding: "5px 11px", borderRadius: 8, color: "var(--st-converted)", background: statusBg("var(--st-converted)") }}><i className="ph-fill ph-check-circle" />{preview.valid} valid</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, padding: "5px 11px", borderRadius: 8, color: "var(--st-followup)", background: statusBg("var(--st-followup)") }}><i className="ph-fill ph-copy" />{preview.duplicateCount} duplicates</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, padding: "5px 11px", borderRadius: 8, color: "var(--st-overdue)", background: statusBg("var(--st-overdue)") }}><i className="ph-fill ph-warning-circle" />{preview.errorCount} errors</span>
              <span style={{ alignSelf: "center", fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{preview.rowCount} rows</span>
            </div>
          </div>
          <div className="cd-scroll" style={{ maxHeight: 320, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "var(--surface-2)" }}>
                  {["#", "Name", "Contact", "Category", "Status"].map((h) => <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontSize: 10, textTransform: "uppercase", color: "var(--fg-3)" }}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {(preview.rows || []).map((r) => {
                  const color = r.status === "valid" ? "var(--st-converted)" : r.status === "duplicate" ? "var(--st-followup)" : "var(--st-overdue)";
                  return (
                    <tr key={r.num} style={{ borderTop: "1px solid var(--border)" }}>
                      <td style={{ padding: "8px 16px", fontFamily: MONO, fontSize: 11, color: "var(--fg-3)" }}>{r.num}</td>
                      <td style={{ padding: "8px 12px", fontSize: 12, fontWeight: 500 }}>{r.name}</td>
                      <td style={{ padding: "8px 12px", fontSize: 11.5, color: "var(--fg-2)", fontFamily: MONO }}>{r.contact}</td>
                      <td style={{ padding: "8px 12px", fontSize: 11.5, color: "var(--fg-2)" }}>{r.cat}</td>
                      <td style={{ padding: "8px 12px" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 600, padding: "2px 8px", borderRadius: 20, color, background: statusBg(color) }}>{r.status === "valid" ? "Valid" : r.status === "duplicate" ? "Duplicate" : "Error"}</span>
                        {r.note ? <span style={{ fontSize: 10.5, color: "var(--fg-3)", marginLeft: 6 }}>{r.note}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {preview.rowCount > 12 ? <div style={{ padding: "10px 16px", fontSize: 11, color: "var(--fg-3)", fontStyle: "italic" }}>{preview.rowCount - 12} more rows…</div> : null}
          </div>
          <div style={{ display: "flex", gap: 10, padding: "14px 18px", borderTop: "1px solid var(--border)" }}>
            <button type="button" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const r = await api<NonNullable<typeof result>>("/api/leads/import", {
                  method: "POST",
                  body: JSON.stringify({
                    stage: "confirm", filename, csv, mapping, duplicateMode: dupMode,
                    defaultSourceId: defSource || undefined,
                    defaultCategoryId: defCat || undefined,
                    defaultStaffId: defStaff === "auto" ? undefined : defStaff,
                  }),
                });
                setResult(r);
                setStep(3);
                await loadJobs();
              } catch (e) { onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
              finally { setBusy(false); }
            }} style={{ padding: "9px 18px", border: "none", borderRadius: 9, background: "var(--st-converted)", color: "#fff", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>
              <i className="ph-bold ph-upload-simple" /> Import {preview.valid + (dupMode !== "skip" ? preview.duplicateCount : 0)} Leads
            </button>
            <button type="button" onClick={() => setStep(1)} style={{ padding: "9px 16px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontWeight: 500, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>← Back to mapping</button>
          </div>
        </div>
      )}
      {step === 3 && result && (
        <div style={{ ...card, padding: 22 }}>
          <div style={{ textAlign: "center", paddingBottom: 18, borderBottom: "1px solid var(--border)" }}>
            <span style={{ width: 52, height: 52, borderRadius: "50%", display: "inline-grid", placeItems: "center", background: "color-mix(in oklab,var(--st-converted) 15%,transparent)", color: "var(--st-converted)" }}><i className="ph-bold ph-check-circle" style={{ fontSize: 26 }} /></span>
            <div style={{ fontWeight: 700, fontSize: 16, marginTop: 10 }}>Import complete</div>
            <div style={{ fontSize: 12, color: "var(--fg-3)" }}>{result.filename}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 10, margin: "18px 0" }}>
            {[
              [result.createdCount, "Created", "var(--st-converted)"],
              [0, "Updated", "var(--fg)"],
              [result.duplicateCount, "Duplicates", "var(--st-followup)"],
              [result.skippedCount, "Skipped", "var(--fg)"],
              [result.failedCount, "Failed", "var(--st-overdue)"],
            ].map(([n, l, c]) => (
              <div key={String(l)} style={{ textAlign: "center" }}><div style={{ fontSize: 22, fontWeight: 700, fontFamily: MONO, color: String(c) }}>{n}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)" }}>{l}</div></div>
            ))}
          </div>
          {(() => {
            let errs: { row: number; message: string }[] = [];
            try { errs = JSON.parse(result.errorReport || "[]"); } catch { /* ignore */ }
            if (!errs.length) return null;
            return (
              <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden", marginBottom: 16 }}>
                <div style={{ padding: "9px 14px", background: "var(--surface-2)", fontSize: 11.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 7 }}><i className="ph ph-warning-circle" style={{ color: "var(--st-overdue)" }} />Error report ({errs.length} rows) — corrected rows can be re-uploaded</div>
                {errs.slice(0, 20).map((e) => (
                  <div key={e.row + e.message} style={{ display: "flex", gap: 14, padding: "8px 14px", borderTop: "1px solid var(--border)", fontSize: 11.5 }}>
                    <span style={{ fontFamily: MONO, color: "var(--fg-3)", width: 44 }}>Row {e.row}</span>
                    <span style={{ color: "var(--fg-2)" }}>{e.message}</span>
                  </div>
                ))}
              </div>
            );
          })()}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={() => onGoLeads?.()} style={{ padding: "9px 18px", border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>View imported leads</button>
            <button type="button" onClick={() => { setStep(0); setPreview(null); setResult(null); setCsv(""); }} style={{ padding: "9px 16px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontWeight: 500, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Import another file</button>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, downloadFile, EMAP, fmtDate, fmtDateTime, initials, money, rel, statusBg } from "@/lib/client";
import { AutomationsView } from "./AutomationsView";
import { ImportWizard, IntegrationsPanel, SetupCenter, setupIncompleteCount, type SetupTab } from "./SetupCenter";

type Screen = "boot" | "login" | "dashboard" | "leads" | "lead" | "queue" | "perf" | "reports" | "config" | "websites" | "roles" | "audit" | "setup" | "import" | "integrations" | "automations";
type Modal = "followup" | "convert" | "assign" | "close" | "newlead" | "appointment" | "dup" | "edit" | "config" | "invite" | "bulk" | null;

type Staff = { id: string; name: string; email: string; role: string; roleKey: string; color: string; status: string; leads: number };
type Cat = { id: string; name: string; color: string; websiteName?: string | null; active: boolean; count?: number; defaultAssigneeId?: string | null };
type Status = { id: string; key: string; name: string; color: string; icon: string; isTerminal: boolean };
type Source = { id: string; name: string; type?: string; description?: string; active?: boolean; count?: number };
type LeadRow = {
  id: string; publicId: string; name: string; email: string | null; phone: string | null;
  priority: string; overdue: boolean; dueToday: boolean; followUpCount: number;
  lastContactAt: string | null; nextFollowUpAt: string | null; createdAt: string;
  status: Status; category: { id: string; name: string; color: string } | null;
  source: { id: string; name: string } | null; website: { id: string; name: string } | null;
  form?: { id: string; name: string } | null;
  assignee: { id: string; name: string; color: string } | null;
  conversion: { value: number } | null; appointment: { scheduledAt: string; status: string } | null;
  canConvert: boolean; canClose: boolean; canReopen: boolean; canAppointment?: boolean;
  allowedTransitions?: string[];
  prevResult?: string;
};
type LeadDetail = LeadRow & {
  message?: string | null;
  customValues?: { id: string; name: string; key: string; fieldType: string; value: string }[];
  followUps: { id?: string; seq: number; method: string; methodIcon: string; result: string | null; notes: string | null; staff: string; when: string; next: string | null }[];
  timeline: { type: string; title: string; detail: string | null; when: string; actor: string }[];
  audit: { event: string; change: string | null; when: string; actor: string }[];
  appointments?: { id: string; scheduledAt: string; status: string; notes: string | null }[];
};
type Bootstrap = {
  me: { id: string; name: string; email: string; roleKey: string; roleName: string; color: string; orgName: string; permissions: string[]; demoMode?: boolean };
  org: { name: string; businessType?: string; maxFollowUps: number; timezone?: string; currency?: string; followUpClosePolicy?: string; setupCompletedAt?: string | null };
  categories: Cat[]; sources: Source[]; statuses: Status[]; staff: Staff[];
  assignmentRules?: { id: string; categoryId: string; sourceId: string | null; staffId: string }[];
  websites?: { id: string; name: string; domain: string; status: string; sourceId?: string | null }[];
  testLeadDone?: boolean;
  contactMethods: { id: string; name: string; icon: string; active?: boolean }[];
  followUpResults: { name: string }[]; closeReasons: { name: string }[];
  customFields?: { id: string; name: string; key: string; fieldType: string; options: string[]; required: boolean }[];
  savedFilters?: { id: string; name: string; flag: string; query: Record<string, string> }[];
  demoMode?: boolean;
};
type Dash = {
  counts: Record<string, number>;
  rates: { contact: number; appointment: number; conversion: number; avgRevenue: number };
  funnel: { name: string; count: number; pct: number }[];
  leadsTrend: { label: string; value: number; h: number }[];
  leadsTrendTotal: number;
  sourceRows: { name: string; leads: number; cr: number; width: number }[];
  categoryRows: { name: string; color: string; leads: number; cr: number }[];
  sourceReport: { name: string; leads: number; appts: number; conv: number; rate: number }[];
  categoryReport: { name: string; color: string; leads: number; appts: number; conv: number; rate: number }[];
  staff: { id: string; name: string; role: string; color: string; assigned: number; contacted: number; followups: number; appointments: number; converted: number; pending: number; overdue: number; cr: number }[];
  attention: LeadRow[];
  recentActivity: { actor: string; title: string; lead?: string; type: string; when: string }[];
};

const FUNNEL_COLORS = ["var(--st-new)","var(--st-contacted)","var(--st-interested)","var(--st-appt)","var(--st-converted)"];
const PR: Record<string, string> = { Urgent: "var(--pr-urgent)", High: "var(--pr-high)", Normal: "var(--pr-normal)", Low: "var(--pr-low)" };
const PAGE_SIZE = 9;
const MONO = "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, monospace";
const SCREEN_KEY = "cadence_screen";
const APP_SCREENS: Screen[] = ["dashboard", "leads", "lead", "queue", "perf", "reports", "config", "websites", "roles", "audit", "setup", "import", "integrations", "automations"];
function readSavedScreen(): Screen | null {
  try {
    const s = sessionStorage.getItem(SCREEN_KEY);
    if (s && (APP_SCREENS as string[]).includes(s)) return s as Screen;
  } catch {
    /* ignore */
  }
  return null;
}
const emptyFilters = { status: "", staff: "", category: "", source: "", website: "", flag: "", priority: "", date: "", cfId: "", cfValue: "" };
function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const inp: React.CSSProperties = { width: "100%", marginTop: 5, padding: "9px 10px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12.5, WebkitAppearance: "none", appearance: "none", outline: "none", boxSizing: "border-box" };
const lbl: React.CSSProperties = { fontSize: 11.5, fontWeight: 600, color: "var(--fg-2)" };
const ROLE_COLS = ["Owner", "Manager", "Agent", "Viewer"];

export default function CadenceApp() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [screen, setScreen] = useState<Screen>("boot");
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [dash, setDash] = useState<Dash | null>(null);
  const [queue, setQueue] = useState<{ overdue: LeadRow[]; today: LeadRow[]; upcoming: LeadRow[]; completed: LeadRow[] } | null>(null);
  const [leads, setLeads] = useState<{ data: LeadRow[]; total: number; page: number; pageCount: number } | null>(null);
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [audit, setAudit] = useState<{ actor: string; action: string; target: string | null; change: string | null; when: string }[]>([]);
  const [notifs, setNotifs] = useState<{ id: string; leadId: string | null; title: string; body: string; unread: boolean; createdAt: string; type: string }[]>([]);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [sortCol, setSortCol] = useState("created");
  const [sortDir, setSortDir] = useState("desc");
  const [filters, setFilters] = useState(emptyFilters);
  const [navOpen, setNavOpen] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [leadTab, setLeadTab] = useState("timeline");
  const [modal, setModal] = useState<Modal>(null);
  const [modalLeadId, setModalLeadId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [dupHit, setDupHit] = useState<LeadRow[] | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; icon: string; color: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organization, setOrganization] = useState("");
  const [needOrg, setNeedOrg] = useState(false);
  const [loginErr, setLoginErr] = useState<string | null>(null);
  const [authView, setAuthView] = useState<"login" | "register" | "otp">("login");
  const [showPassword, setShowPassword] = useState(false);
  const [showPassword2, setShowPassword2] = useState(false);
  const [remember, setRemember] = useState(true);
  const [regName, setRegName] = useState("");
  const [regFirst, setRegFirst] = useState("");
  const [regLast, setRegLast] = useState("");
  const [regOrg, setRegOrg] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [setupTab, setSetupTab] = useState<SetupTab | undefined>();
  const [demoMode, setDemoMode] = useState(false);
  const [roleMatrix, setRoleMatrix] = useState<{ roles: { id: string; name: string; key: string }[]; matrix: { group: string; perms: { key: string; cells: boolean[] }[] }[] } | null>(null);
  const [reports, setReports] = useState<Dash | null>(null);
  const toastTimer = useRef<number | null>(null);

  const me = boot?.me;
  const has = (key: string) => Boolean(me?.permissions?.includes(key) || me?.roleKey === "owner");
  const isManager = has("leads.view_all");
  const showDemo = demoMode || Boolean(boot?.demoMode || me?.demoMode);

  const showToast = (msg: string, icon = "ph ph-check-circle", color = "var(--st-converted)") => {
    setToast({ msg, icon, color });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  };

  const loadBoot = useCallback(async () => {
    const b = await api<Bootstrap>("/api/bootstrap");
    setBoot(b);
    return b;
  }, []);

  const loadDash = useCallback(async () => setDash(await api<Dash>("/api/dashboard")), []);
  const loadQueue = useCallback(async () => setQueue(await api("/api/queue")), []);
  const loadNotifs = useCallback(async () => {
    const n = await api<{ items: typeof notifs }>("/api/notifications");
    setNotifs(n.items);
  }, []);
  const leadListParams = useCallback((opts?: { page?: number; pageSize?: number }) => {
    return new URLSearchParams({
      search: debounced, status: filters.status, staff: filters.staff, category: filters.category,
      source: filters.source, website: filters.website, flag: filters.flag, priority: filters.priority, date: filters.date,
      cfId: filters.cfId, cfValue: filters.cfValue, page: String(opts?.page ?? page), pageSize: String(opts?.pageSize ?? PAGE_SIZE), sortCol, sortDir,
    });
  }, [debounced, filters, page, sortCol, sortDir]);
  const loadLeads = useCallback(async () => {
    setLeads(await api(`/api/leads?${leadListParams()}`));
  }, [leadListParams]);
  const openLead = useCallback(async (id: string) => {
    const d = await api<LeadDetail>(`/api/leads/${id}`);
    setDetail(d); setLeadTab("timeline"); setScreen("lead"); setNotifOpen(false);
  }, []);

  useEffect(() => {
    if (screen === "login" || screen === "boot") return;
    try { sessionStorage.setItem(SCREEN_KEY, screen); } catch { /* ignore */ }
  }, [screen]);

  useEffect(() => {
    const t = window.setTimeout(() => { setDebounced(search); setPage(1); }, 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    api<{ demoMode: boolean }>("/api/auth/config").then((r) => {
      setDemoMode(r.demoMode);
    }).catch(() => {});
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/register")) {
      setAuthView("register");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await api("/api/auth/me");
        const b = await loadBoot();
        if (cancelled) return;
        const incomplete = !b.org.setupCompletedAt && (b.me.roleKey === "owner" || b.me.permissions?.includes("settings.manage"));
        const sp = new URLSearchParams(window.location.search);
        const path = window.location.pathname;
        if (path.startsWith("/automations")) {
          setScreen("automations");
        } else if (path.startsWith("/settings") || sp.get("setup") === "integrations") {
          setSetupTab("integrations");
          setScreen("integrations");
          if (sp.get("setup") === "integrations") window.history.replaceState({}, "", path);
        } else if (sp.get("setup") === "sources") {
          setSetupTab("sources");
          setScreen("setup");
          if (sp.get("oauth") === "connected") showToast("Source connected");
          else if (sp.get("oauth") === "error") showToast(sp.get("reason") || "Could not connect", "ph ph-warning", "var(--st-overdue)");
          window.history.replaceState({}, "", window.location.pathname);
        } else {
          const saved = readSavedScreen();
          setScreen((cur) => {
            if (cur !== "boot" && cur !== "login") return cur;
            if (saved) return saved;
            return incomplete && !b.demoMode ? "setup" : "dashboard";
          });
        }
        await Promise.all([loadDash(), loadNotifs()]);
      } catch {
        if (!cancelled) setScreen((cur) => (cur === "boot" || cur === "login" ? "login" : cur));
      }
    })();
    return () => { cancelled = true; };
    // Restore session once on mount. Do not bounce a logged-in screen back to login/dashboard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (screen === "leads") loadLeads().catch(() => setError("Could not load leads")); }, [screen, loadLeads]);
  useEffect(() => { if (screen === "queue") loadQueue().catch(() => setError("Could not load queue")); }, [screen, loadQueue]);
  useEffect(() => { if (screen === "dashboard") loadDash().catch(() => setError("Could not load dashboard")); }, [screen, loadDash]);
  useEffect(() => {
    if (screen === "audit") api<{ items: typeof audit }>("/api/audit").then((r) => setAudit(r.items)).catch(() => setError("Forbidden"));
  }, [screen]);
  useEffect(() => {
    if (screen === "reports") api<Dash>("/api/reports").then(setReports).catch(() => setError("Forbidden"));
  }, [screen]);
  useEffect(() => {
    if (screen === "roles" || screen === "setup") api<{ roles: { id: string; name: string; key: string }[]; matrix: { group: string; perms: { key: string; cells: boolean[] }[] }[] }>("/api/roles").then(setRoleMatrix).catch(() => setError("Forbidden"));
  }, [screen]);

  useEffect(() => {
    const id = window.setInterval(() => { if (screen !== "login" && screen !== "boot") loadNotifs().catch(() => {}); }, 30000);
    return () => window.clearInterval(id);
  }, [screen, loadNotifs]);

  async function loginAs(em: string, pw = password) {
    setLoginErr(null); setBusy(true);
    try {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email: em, password: pw, organization: organization || undefined, remember }) });
      const b = await loadBoot();
      const incomplete = !b.org.setupCompletedAt && (b.me.roleKey === "owner" || b.me.permissions?.includes("settings.manage"));
      setScreen(incomplete ? "setup" : "dashboard");
      await Promise.all([loadDash(), loadNotifs()]);
    } catch (e) {
      const err = e as ApiError;
      if (err.data?.reason === "multiple_organizations") setNeedOrg(true);
      if (err.data?.reason === "verify_otp") {
        setAuthView("otp");
        setLoginErr("Enter the verification code we emailed you.");
      } else {
        setLoginErr(err.message);
      }
    } finally { setBusy(false); }
  }

  async function submitRegister() {
    setLoginErr(null); setBusy(true);
    try {
      const r = await api<{ email: string; previewCode?: string; mailSent?: boolean }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: `${regFirst} ${regLast}`.trim() || regName,
          email,
          password,
          confirmPassword,
          organizationName: regOrg,
          acceptTerms,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      setAuthView("otp");
      setLoginErr(r.previewCode ? `Development code: ${r.previewCode}` : r.mailSent === false ? "Code created. Configure email delivery to send it automatically." : "We sent a 6-digit code to your email.");
    } catch (e) {
      setLoginErr((e as Error).message);
    } finally { setBusy(false); }
  }

  async function submitOtp() {
    setLoginErr(null); setBusy(true);
    try {
      await api("/api/auth/verify-otp", { method: "POST", body: JSON.stringify({ email, code: otpCode }) });
      const b = await loadBoot();
      setAuthView("login");
      setScreen("setup");
      await Promise.all([loadDash(), loadNotifs()]);
      void b;
    } catch (e) {
      setLoginErr((e as Error).message);
    } finally { setBusy(false); }
  }

  async function logout() {
    try { sessionStorage.removeItem(SCREEN_KEY); } catch { /* ignore */ }
    await api("/api/auth/logout", { method: "POST" });
    setBoot(null); setDash(null); setScreen("login");
  }

  async function switchUser(id: string) {
    try {
      await api("/api/auth/switch", { method: "POST", body: JSON.stringify({ userId: id }) });
      await loadBoot(); setScreen("dashboard"); await Promise.all([loadDash(), loadNotifs()]);
    } catch (e) { showToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); }
  }

  function openModal(type: Modal, leadId?: string) {
    setModalLeadId(leadId || detail?.id || null);
    setDupHit(null);
    const f: Record<string, string> = {};
    if (type === "followup") Object.assign(f, { method: "Phone Call", result: "No Answer", notes: "", next: "3", status: "followup" });
    if (type === "convert") Object.assign(f, { date: new Date().toISOString().slice(0, 10), value: "", notes: "" });
    if (type === "close") f.reason = boot?.closeReasons[0]?.name || "No Response";
    if (type === "newlead") Object.assign(f, { name: "", phone: "", email: "", cat: boot?.categories.find(c => c.active)?.id || "", source: boot?.sources[0]?.id || "", staff: boot?.staff.find(s => s.roleKey !== "owner" && s.status === "active")?.id || "" });
    if (type === "appointment") Object.assign(f, { when: "", notes: "" });
    if (type === "edit" && detail) Object.assign(f, { name: detail.name, phone: detail.phone || "", email: detail.email || "", cat: detail.category?.id || "", source: detail.source?.id || "", priority: detail.priority, message: detail.message || "" });
    if (type === "config") Object.assign(f, { kind: "category", name: "", color: "#6366f1", icon: "ph-tag" });
    if (type === "invite") Object.assign(f, { name: "", email: "", roleKey: "staff" });
    if (type === "bulk") Object.assign(f, { action: "assign", assignedUserId: boot?.staff.find(s => s.roleKey === "staff")?.id || "", statusKey: "contacted", reason: boot?.closeReasons[0]?.name || "Other", tag: "" });
    setForm(f); setModal(type);
  }

  async function refreshAll() {
    await Promise.all([loadDash(), loadNotifs(), screen === "leads" ? loadLeads() : Promise.resolve(), screen === "queue" ? loadQueue() : Promise.resolve()]);
    if (detail) { try { setDetail(await api(`/api/leads/${detail.id}`)); } catch { /* ignore */ } }
  }

  async function run(fn: () => Promise<void>, ok: string, icon?: string, color?: string) {
    setBusy(true); setError(null);
    try { await fn(); setModal(null); showToast(ok, icon, color); await refreshAll(); }
    catch (e) {
      const err = e as ApiError;
      if (err.status === 409 && err.data?.duplicates) { setDupHit(err.data.duplicates as LeadRow[]); setModal("dup"); }
      else showToast(err.message, "ph ph-warning", "var(--st-overdue)");
    } finally { setBusy(false); }
  }

  const overdueCount = dash?.counts.overdue || 0;
  const go = (s: Screen) => {
    if (s === "setup") setSetupTab(undefined);
    if (s === "integrations") setSetupTab("integrations");
    setScreen(s);
    setNotifOpen(false);
    setError(null);
  };
  const mk = (key: Screen, label: string, icon: string, badge?: number | string) => {
    const active = screen === key || (key === "leads" && screen === "lead");
    return { key, label, icon: "ph " + icon, badge: badge || "", active };
  };
  const workItems = [
    mk("dashboard", "Dashboard", "ph-squares-four"),
    mk("leads", isManager ? "Leads" : "My Leads", "ph-users-three"),
    mk("queue", "Follow-Up Queue", "ph-list-checks", overdueCount || ""),
    ...(has("reports.view") ? [mk("reports", "Reports", "ph-chart-line")] : []),
  ];
  const mgmt = [
    ...(has("reports.staff_performance") ? [mk("perf", "Staff Performance", "ph-trophy")] : []),
    ...(has("settings.manage") ? [mk("setup", "Setup Center", "ph-sliders", boot ? setupIncompleteCount(boot) || "" : "")] : []),
    ...(has("settings.manage") ? [mk("integrations", "API & Integrations", "ph-key")] : []),
    ...(has("settings.manage") ? [mk("automations", "Automations", "ph-flow-arrow")] : []),
    ...(has("audit.view") ? [mk("audit", "Audit Log", "ph-scroll")] : []),
  ];
  const navSections = mgmt.length ? [{ title: "Workspace", items: workItems }, { title: "Management", items: mgmt }] : [{ title: "Workspace", items: workItems }];
  const titles: Record<string, [string, string]> = {
    dashboard: ["Dashboard", isManager ? `Business overview · ${me?.orgName || ""}` : `Your workspace · ${me?.name || ""}`],
    leads: ["Leads", "Manage and act on your pipeline"], lead: ["Lead detail", ""],
    queue: ["Follow-Up Queue", "Your daily action list"], perf: ["Staff Performance", "People metrics across the team"],
    reports: ["Reports", "Business analytics"], websites: ["Website forms", "Choose which site and form send leads here"],
    setup: ["Setup Center", "Configure Cadence — no code required"],
    integrations: ["API & Integrations", "Copy webhook URLs, API keys, and Hub environment variables"],
    automations: ["Automations", "Forward new leads to n8n, Zapier, Make, or your CRM"],
    import: ["Import leads", "Upload a spreadsheet of existing contacts"],
    config: ["Configuration", "Categories, statuses & rules"],
    roles: ["Roles & Permissions", "Access control"], audit: ["Audit Log", "Immutable activity history"],
  };
  const [pageTitle, pageSubtitle] = titles[screen] || ["", ""];
  const notifCount = notifs.filter((n) => n.unread).length;
  const modalLead = detail && detail.id === modalLeadId ? detail : leads?.data.find((l) => l.id === modalLeadId) || detail;

  const loginRoles = useMemo(() => {
    const demo = [
      { name: "Alex Reyes", role: "Owner", color: "#3b82f6", email: "alex@northwind.co" },
      { name: "Sarah Miller", role: "Manager", color: "#6366f1", email: "sarah@northwind.co" },
      { name: "James Carter", role: "Sales Agent", color: "#0d9488", email: "james@northwind.co" },
      { name: "Emily Wilson", role: "Sales Agent", color: "#d97706", email: "emily@northwind.co" },
      { name: "Daniel Brown", role: "Receptionist", color: "#db2777", email: "daniel@northwind.co" },
    ];
    return demo;
  }, []);

  if (screen === "boot") {
    return (
      <div data-theme={theme} style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--fg)", display: "grid", placeItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: 18 }}>
          <span style={{ width: 30, height: 30, borderRadius: 8, background: "var(--primary)", color: "#fff", display: "grid", placeItems: "center" }}><i className="ph-bold ph-pulse" style={{ fontSize: 18 }} /></span>
          Cadence
        </div>
      </div>
    );
  }

  if (screen === "login") {
    return (
      <div data-theme={theme} className="cd-shell" style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--fg)", fontFamily: "inherit" }}>
        <div className="cd-login-grid" style={{ minHeight: "100vh", display: "grid", gridTemplateColumns: "1.1fr 1fr" }}>
          <div className="cd-login-hero" style={{ position: "relative", overflow: "hidden", background: "linear-gradient(155deg,#4f46e5,#1e1b4b 70%)", color: "#fff", padding: "56px 60px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 11, fontWeight: 700, fontSize: 19, letterSpacing: "-.01em" }}>
              <span style={{ width: 30, height: 30, borderRadius: 8, background: "#fff", color: "#4f46e5", display: "grid", placeItems: "center" }}><i className="ph-bold ph-pulse" style={{ fontSize: 18 }} /></span>Cadence
            </div>
            <div>
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-.02em", lineHeight: 1.15, maxWidth: "15ch" }}>Every lead, followed up on time.</div>
              <p style={{ color: "#c7c9f5", fontSize: 14, maxWidth: "42ch", marginTop: 16, lineHeight: 1.6 }}>A configurable Lead Management CRM — intake, assignment, structured follow-up, and conversion across every website and vertical you run.</p>
              <div style={{ display: "flex", gap: 26, marginTop: 34 }}>
                <div><div style={{ fontSize: 24, fontWeight: 700, fontFamily: MONO }}>Intake</div><div style={{ fontSize: 12, color: "#a5a7ee" }}>Website to CRM</div></div>
                <div><div style={{ fontSize: 24, fontWeight: 700, fontFamily: MONO }}>Follow-up</div><div style={{ fontSize: 12, color: "#a5a7ee" }}>Never miss a lead</div></div>
                <div><div style={{ fontSize: 24, fontWeight: 700, fontFamily: MONO }}>Convert</div><div style={{ fontSize: 12, color: "#a5a7ee" }}>Pipeline to close</div></div>
              </div>
            </div>
            <div style={{ fontSize: 12, color: "#a5a7ee" }}>{showDemo ? "Demo workspace" : "Cadence Lead CRM"}</div>
          </div>
          <div className="cd-login-panel" style={{ display: "grid", placeItems: "center", padding: 32 }}>
            <div className="cd-login-form" style={{ width: "100%", maxWidth: 340 }}>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-.01em" }}>{authView === "register" ? "Create your workspace" : authView === "otp" ? "Check your email" : "Sign in"}</div>
              <div style={{ color: "var(--fg-2)", marginTop: 4, marginBottom: 26 }}>
                {authView === "register" ? "Start a new organization. You'll be the Owner." : authView === "otp" ? `We sent a 6-digit code to ${email || "your email"}. Enter it below to activate your account.` : showDemo ? "Welcome back. Pick a workspace role to explore." : "Sign in with your work email."}
              </div>
              {authView === "otp" ? (
                <>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Verification code</label>
                  <input value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" style={{ width: "100%", margin: "6px 0 16px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 18, letterSpacing: "0.2em", fontFamily: MONO, textAlign: "center", boxSizing: "border-box" }} />
                  {loginErr && <div style={{ color: loginErr.startsWith("Development") || loginErr.startsWith("We sent") || loginErr.startsWith("Code created") ? "var(--fg-2)" : "var(--st-overdue)", fontSize: 12, marginBottom: 10 }}>{loginErr}</div>}
                  <button disabled={busy || otpCode.length < 6} onClick={() => void submitOtp()} className="cd-primary" style={{ width: "100%", padding: 12, border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Verify and continue</button>
                  <button disabled={busy} type="button" onClick={async () => { try { await api("/api/auth/resend-otp", { method: "POST", body: JSON.stringify({ email }) }); setLoginErr("A new code was sent."); } catch (e) { setLoginErr((e as Error).message); } }} style={{ width: "100%", marginTop: 8, padding: 10, border: "none", background: "none", color: "var(--primary)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Resend code</button>
                  <button type="button" onClick={() => { setAuthView("login"); setLoginErr(null); }} style={{ width: "100%", marginTop: 4, padding: 8, border: "none", background: "none", color: "var(--fg-3)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Back to sign in</button>
                </>
              ) : authView === "register" ? (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>First name</label>
                      <input value={regFirst} onChange={(e) => { setRegFirst(e.target.value); setRegName(`${e.target.value} ${regLast}`.trim()); }} autoComplete="given-name" style={{ width: "100%", margin: "6px 0 12px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Last name</label>
                      <input value={regLast} onChange={(e) => { setRegLast(e.target.value); setRegName(`${regFirst} ${e.target.value}`.trim()); }} autoComplete="family-name" style={{ width: "100%", margin: "6px 0 12px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                    </div>
                  </div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Organization name</label>
                  <input value={regOrg} onChange={(e) => setRegOrg(e.target.value)} autoComplete="organization" style={{ width: "100%", margin: "6px 0 12px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" style={{ width: "100%", margin: "6px 0 12px", padding: "11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Password</label>
                  <div style={{ position: "relative", margin: "6px 0 12px" }}>
                    <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" style={{ width: "100%", padding: "11px 40px 11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                    <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer" }}><i className={showPassword ? "ph ph-eye-slash" : "ph ph-eye"} /></button>
                  </div>
                  <div style={{ height: 4, borderRadius: 99, background: "var(--surface-3)", marginBottom: 8, overflow: "hidden" }}><div style={{ height: "100%", width: `${(password.length >= 14 ? 4 : password.length >= 10 && /[A-Z]/.test(password) && /[0-9]/.test(password) ? 3 : password.length >= 10 ? 2 : password.length > 0 ? 1 : 0) * 25}%`, background: "var(--primary)" }} /></div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Confirm password</label>
                  <div style={{ position: "relative", margin: "6px 0 12px" }}>
                    <input type={showPassword2 ? "text" : "password"} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" style={{ width: "100%", padding: "11px 40px 11px 12px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" }} />
                    <button type="button" onClick={() => setShowPassword2((v) => !v)} aria-label={showPassword2 ? "Hide password" : "Show password"} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer" }}><i className={showPassword2 ? "ph ph-eye-slash" : "ph ph-eye"} /></button>
                  </div>
                  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "var(--fg-2)", marginBottom: 14 }}>
                    <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} style={{ marginTop: 2 }} />
                    I agree to the Terms of Service and Privacy Policy.
                  </label>
                  {loginErr && <div style={{ color: "var(--st-overdue)", fontSize: 12, marginBottom: 10 }}>{loginErr}</div>}
                  <button disabled={busy} onClick={() => void submitRegister()} className="cd-primary" style={{ width: "100%", padding: 12, border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Create Account</button>
                  <div style={{ textAlign: "center", marginTop: 16, fontSize: 12, color: "var(--fg-3)" }}>Already have an account? <button type="button" onClick={() => { setAuthView("login"); setLoginErr(null); }} style={{ border: "none", background: "none", color: "var(--primary)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>Sign in</button></div>
                </>
              ) : (
                <>
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Email</label>
              <div style={{ position: "relative", margin: "6px 0 16px" }}>
                <i className="ph ph-envelope-simple" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--fg-3)" }} />
                <input type="text" name="login-id" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} style={{ width: "100%", padding: "11px 12px 11px 36px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", WebkitAppearance: "none", appearance: "none", outline: "none", boxSizing: "border-box" }} />
              </div>
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Password</label>
              <div style={{ position: "relative", margin: "6px 0 12px" }}>
                <i className="ph ph-lock-simple" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--fg-3)" }} />
                <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" style={{ width: "100%", padding: "11px 40px 11px 36px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit" }} />
                <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Hide password" : "Show password"} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer" }}><i className={showPassword ? "ph ph-eye-slash" : "ph ph-eye"} /></button>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, fontSize: 12 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--fg-2)", cursor: "pointer", userSelect: "none" }}><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} style={{ cursor: "pointer", accentColor: "var(--primary)", width: 15, height: 15 }} /> Remember me</label>
                <a href="/forgot-password" style={{ color: "var(--primary)", textDecoration: "none", fontWeight: 500 }}>Forgot password?</a>
              </div>
              {needOrg && (
                <>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "var(--fg-2)" }}>Organization</label>
                  <div style={{ position: "relative", margin: "6px 0 20px" }}>
                    <i className="ph ph-buildings" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--fg-3)" }} />
                    <input value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Workspace name" style={{ width: "100%", padding: "11px 12px 11px 36px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", fontSize: 13, fontFamily: "inherit", WebkitAppearance: "none", appearance: "none", outline: "none", boxSizing: "border-box" }} />
                  </div>
                </>
              )}
              {loginErr && <div style={{ color: "var(--st-overdue)", fontSize: 12, marginBottom: 10 }}>{loginErr}</div>}
              <button disabled={busy} onClick={() => loginAs(email, password)} className="cd-primary" style={{ width: "100%", padding: 12, border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Sign in</button>
              {showDemo && (
                <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "20px 0", color: "var(--fg-3)", fontSize: 12 }}><div style={{ flex: 1, height: 1, background: "var(--border)" }} />or continue as<div style={{ flex: 1, height: 1, background: "var(--border)" }} /></div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {loginRoles.map((r) => (
                  <button key={r.email} onClick={() => loginAs(r.email, "demopassword")} className="cd-rolebtn" style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "9px 12px", border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                    <span style={{ width: 28, height: 28, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: r.color }}>{initials(r.name)}</span>
                    <span style={{ flex: 1 }}><span style={{ fontWeight: 600, display: "block" }}>{r.name}</span><span style={{ color: "var(--fg-3)", fontSize: 11 }}>{r.role}</span></span>
                    <i className="ph ph-arrow-right" style={{ color: "var(--fg-3)" }} />
                  </button>
                ))}
              </div>
                </>
              )}
              <div style={{ textAlign: "center", marginTop: 20, fontSize: 12, color: "var(--fg-3)" }}>New to Cadence? <button type="button" onClick={() => { setAuthView("register"); setLoginErr(null); }} style={{ border: "none", background: "none", color: "var(--primary)", fontWeight: 600, fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: 0 }}>Create an account</button></div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!me) {
    return <div data-theme={theme} style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "var(--fg-3)" }}>Loading…</div>;
  }

  const pages = leads?.pageCount || 1;

  return (
    <div data-theme={theme} className="cd-shell" style={{ minHeight: "100vh", background: "var(--bg)", color: "var(--fg)", fontFamily: "inherit", fontSize: 13, lineHeight: 1.45, WebkitFontSmoothing: "antialiased" }}>
      {navOpen && <div className="cd-nav-overlay" onClick={() => setNavOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(8,11,16,.4)", zIndex: 45 }} />}
      <div style={{ display: "flex", minHeight: "100vh" }}>
        <aside className={`cd-sidebar${navOpen ? " is-open" : ""}`} style={{ width: 236, flexShrink: 0, background: "var(--surface)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", position: "sticky", top: 0, height: "100vh" }}>
          <div style={{ padding: "16px 18px", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--border)" }}>
            <span style={{ width: 30, height: 30, borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", display: "grid", placeItems: "center" }}><i className="ph-bold ph-pulse" style={{ fontSize: 17 }} /></span>
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, letterSpacing: "-.01em", lineHeight: 1.1 }}>Cadence</div><div style={{ fontSize: 11, color: "var(--fg-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{me.orgName}</div></div>
          </div>
          <div className="cd-scroll" style={{ flex: 1, overflowY: "auto", padding: "10px 10px 20px" }}>
            {navSections.map((sec) => (
              <div key={sec.title} style={{ marginTop: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 600, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--fg-3)", padding: "0 10px 6px" }}>{sec.title}</div>
                {sec.items.map((it) => (
                  <button key={it.key} onClick={() => { setNavOpen(false); go(it.key); }} className={`cd-nav${it.active ? " is-active" : ""}`} style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", padding: "8px 10px", marginBottom: 1, border: "none", borderRadius: 8, cursor: "pointer", fontFamily: "inherit", fontSize: 13, textAlign: "left", background: it.active ? "var(--primary-soft)" : "transparent", color: it.active ? "var(--primary)" : "var(--fg-2)", fontWeight: it.active ? 600 : 500 }}>
                    <i className={it.icon} style={{ fontSize: 17, width: 18, flexShrink: 0 }} />
                    <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it.label}</span>
                    {it.badge ? <span style={{ fontSize: 10, fontWeight: 600, padding: "1px 6px", borderRadius: 20, background: it.key === "setup" ? "color-mix(in oklab,var(--st-followup) 18%,transparent)" : "color-mix(in oklab,var(--st-overdue) 15%,transparent)", color: it.key === "setup" ? "var(--st-followup)" : "var(--st-overdue)", fontFamily: MONO }}>{it.badge}</span> : null}
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div style={{ padding: 12, borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: 8, borderRadius: 9, background: "var(--surface-2)" }}>
              <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontWeight: 600, fontSize: 11, flexShrink: 0, background: me.color }}>{initials(me.name)}</span>
              <div style={{ minWidth: 0, flex: 1 }}><div style={{ fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{me.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{me.roleName}</div></div>
              <button onClick={logout} title="Sign out" className="cd-ghost" style={{ border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", padding: 4 }}><i className="ph ph-sign-out" style={{ fontSize: 16 }} /></button>
            </div>
          </div>
        </aside>

        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <header style={{ height: 58, flexShrink: 0, borderBottom: "1px solid var(--border)", background: "color-mix(in oklab,var(--surface) 82%,transparent)", backdropFilter: "blur(8px)", position: "sticky", top: 0, zIndex: 30, display: "flex", alignItems: "center", gap: 14, padding: "0 20px" }}>
            <button type="button" className="cd-nav-toggle cd-iconbtn" onClick={() => setNavOpen(true)} title="Menu" style={{ width: 36, height: 36, border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg-2)", cursor: "pointer", display: "none", placeItems: "center", flexShrink: 0 }}><i className="ph ph-list" style={{ fontSize: 18 }} /></button>
            <div className="cd-header-title">
              <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "-.01em", whiteSpace: "nowrap" }}>{pageTitle}</span>
              {pageSubtitle ? <span style={{ fontSize: 12, color: "var(--fg-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{pageSubtitle}</span> : null}
            </div>
            <div className="cd-header-search cd-search">
              <i className="ph ph-magnifying-glass" aria-hidden />
              <input type="search" name="cadence-lead-q" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-lpignore="true" data-1p-ignore="true" data-form-type="other" value={search} onChange={(e) => { setSearch(e.target.value); setScreen("leads"); }} placeholder="Search leads, phone, email…" />
            </div>
            {has("leads.create") && <button onClick={() => openModal("newlead")} className="cd-primary" style={{ display: "flex", alignItems: "center", gap: 7, padding: "8px 13px", border: "none", borderRadius: 9, background: "var(--primary)", color: "var(--primary-fg)", fontWeight: 600, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}><i className="ph-bold ph-plus" />New Lead</button>}
            <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
              {showDemo && has("staff.manage") && (
              <select value={me.id} onChange={(e) => switchUser(e.target.value)} title="Switch role" style={{ padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg)", fontSize: 12, fontFamily: "inherit", cursor: "pointer", maxWidth: 150 }}>
                {(boot?.staff || [{ id: me.id, name: me.name, role: me.roleName }]).map((s) => (
                  <option key={s.id} value={s.id}>{s.role} · {s.name}</option>
                ))}
              </select>
              )}
              <button onClick={() => setNotifOpen((v) => !v)} title="Notifications" className="cd-iconbtn" style={{ position: "relative", width: 36, height: 36, border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg-2)", cursor: "pointer" }}>
                <i className="ph ph-bell" style={{ fontSize: 16 }} />
                {notifCount ? <span style={{ position: "absolute", top: -4, right: -4, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 20, background: "var(--st-overdue)", color: "#fff", fontSize: 10, fontWeight: 600, display: "grid", placeItems: "center", fontFamily: MONO }}>{notifCount}</span> : null}
              </button>
              <button onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))} title="Toggle theme" className="cd-iconbtn" style={{ width: 36, height: 36, border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg-2)", cursor: "pointer" }}><i className={`ph ${theme === "dark" ? "ph-sun" : "ph-moon"}`} style={{ fontSize: 16 }} /></button>
            </div>
          </header>

          <main className="cd-scroll" style={{ flex: 1, overflowY: "auto", padding: "22px 24px 60px", overflowAnchor: "none" }}>
            {error && <div style={{ marginBottom: 12, padding: "10px 14px", borderRadius: 10, background: "color-mix(in oklab,var(--st-overdue) 12%,transparent)", color: "var(--st-overdue)", fontSize: 12.5 }}>{error}</div>}

            {screen === "dashboard" && isManager && dash && <OwnerDash dash={dash} onOpen={openLead} onPerf={() => go("perf")} />}
            {screen === "dashboard" && !isManager && dash && <StaffDash dash={dash} meId={me.id} onOpen={openLead} onFollow={(id) => openModal("followup", id)} />}
            {screen === "leads" && (
              <LeadsTable
                leads={leads} filters={filters} setFilters={(f) => { setFilters(f); setPage(1); }}
                boot={boot!} selected={selected} setSelected={setSelected} sortCol={sortCol} sortDir={sortDir}
                setSort={(c) => { setSortCol(c); setSortDir(sortCol === c && sortDir === "desc" ? "asc" : "desc"); }}
                page={page} pages={pages} setPage={setPage} onOpen={openLead}
                onSaveFilter={async (name) => {
                  try {
                    await api("/api/filters", { method: "POST", body: JSON.stringify({ name, flag: filters.flag, query: filters }) });
                    await loadBoot();
                    showToast("Filter saved");
                  } catch (e) {
                    showToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
                  }
                }}
                onDeleteFilter={async (id) => {
                  try {
                    await api(`/api/filters?id=${encodeURIComponent(id)}`, { method: "DELETE" });
                    await loadBoot();
                    showToast("Filter deleted");
                  } catch (e) {
                    showToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
                  }
                }}
                canClear={has("leads.delete") || has("leads.edit")}
                onClearLead={(id, name) => {
                  if (!window.confirm(`Clear ${name} from the lead list? This archives the lead.`)) return;
                  void run(async () => {
                    await api(`/api/leads/${id}`, { method: "DELETE" });
                  }, "Lead cleared", "ph ph-trash", "var(--st-overdue)");
                }}
                onBulk={(action) => {
                  if (action === "export") {
                    void (async () => {
                      try {
                        setBusy(true);
                        await downloadFile(`/api/leads/export?${leadListParams({ page: 1, pageSize: 5000 })}`, "cadence-leads.csv");
                        showToast("CSV downloaded");
                      } catch (e) {
                        showToast((e as Error).message || "Could not export leads", "ph ph-warning", "var(--st-overdue)");
                      } finally {
                        setBusy(false);
                      }
                    })();
                    return;
                  }
                  if (action === "archive-filtered") {
                    const n = leads?.total || 0;
                    if (!n) return;
                    if (!window.confirm(`Clear ${n} lead${n === 1 ? "" : "s"} currently in this list? This archives them after you confirm.`)) return;
                    void run(async () => {
                      await api("/api/leads/bulk", {
                        method: "POST",
                        body: JSON.stringify({
                          action: "archive",
                          matchFilters: true,
                          search: debounced,
                          ...filters,
                        }),
                      });
                      setSelected({});
                    }, `${n} lead${n === 1 ? "" : "s"} cleared`, "ph ph-trash", "var(--st-overdue)");
                    return;
                  }
                  if (action === "archive") {
                    const ids = Object.keys(selected).filter((k) => selected[k]);
                    if (!ids.length) return;
                    if (!window.confirm(`Clear ${ids.length} lead${ids.length === 1 ? "" : "s"} from the list? This archives them.`)) return;
                    void run(async () => {
                      await api("/api/leads/bulk", { method: "POST", body: JSON.stringify({ ids, action: "archive" }) });
                      setSelected({});
                    }, `${ids.length} lead${ids.length === 1 ? "" : "s"} cleared`, "ph ph-trash", "var(--st-overdue)");
                    return;
                  }
                  setForm({ action, assignedUserId: boot?.staff.find(s => s.roleKey === "staff")?.id || "", statusKey: "contacted", reason: boot?.closeReasons[0]?.name || "Other", tag: "" });
                  setModal("bulk");
                }}
              />
            )}
            {screen === "lead" && detail && (
              <LeadDetailView
                lead={detail} tab={leadTab} setTab={setLeadTab} onBack={() => go("leads")}
                onFollow={() => openModal("followup", detail.id)} onAssign={() => openModal("assign", detail.id)}
                onConvert={() => openModal("convert", detail.id)} onClose={() => openModal("close", detail.id)}
                onAppt={() => openModal("appointment", detail.id)}
                onEdit={() => openModal("edit", detail.id)}
                canAssign={has("leads.assign") || has("leads.reassign")}
                canConvert={has("leads.convert") && detail.canConvert}
                canClose={has("leads.edit") && detail.canClose}
                canFollow={has("followups.create")}
                canEditFu={has("followups.edit")}
                canAppt={has("appointments.create") && Boolean(detail.canAppointment)}
                canAudit={has("audit.view")}
                canEdit={has("leads.edit")}
                canClear={has("leads.delete") || has("leads.edit")}
                onEditFu={(f) => {
                  setForm({
                    fuId: f.id || "",
                    method: f.method,
                    result: f.result || boot?.followUpResults[0]?.name || "",
                    notes: f.notes || "",
                    when: toLocalInput(f.when),
                    nextAt: toLocalInput(f.next),
                    next: "1",
                    status: detail.status.key,
                  });
                  setModalLeadId(detail.id);
                  setModal("followup");
                }}
                onApptStatus={async (appointmentId, status) => { await run(async () => { await api(`/api/leads/${detail.id}/appointments`, { method: "PATCH", body: JSON.stringify({ appointmentId, status }) }); }, "Appointment updated"); }}
                onInterested={() => run(async () => { await api(`/api/leads/${detail.id}/status`, { method: "POST", body: JSON.stringify({ statusKey: "interested" }) }); }, "Marked as interested", "ph ph-star", "var(--st-interested)")}
                onReopen={() => run(async () => { await api(`/api/leads/${detail.id}/reopen`, { method: "POST" }); }, "Lead reopened", "ph ph-arrow-counter-clockwise", "var(--primary)")}
                onCall={() => {
                  const p = (detail.phone || "").replace(/\D/g, "");
                  if (p) window.location.href = "tel:" + p;
                  showToast(p ? "Opening dialer…" : "No phone number", "ph ph-phone");
                }}
                onEmail={() => {
                  const e = (detail.email || "").trim();
                  if (e) window.location.href = "mailto:" + e;
                  showToast(e ? "Opening email…" : "No email address", "ph ph-envelope-simple", "var(--st-new)");
                }}
                onSms={() => {
                  const p = (detail.phone || "").replace(/\D/g, "");
                  if (p) window.location.href = "sms:" + p;
                  showToast(p ? "Opening messages…" : "No phone number", "ph ph-chat-circle", "var(--st-new)");
                }}
                onWa={() => { window.open("https://wa.me/" + (detail.phone || "").replace(/\D/g, ""), "_blank"); showToast("WhatsApp opened", "ph ph-whatsapp-logo"); }}
                onClear={() => {
                  if (!window.confirm(`Clear ${detail.name} from the lead list? This archives the lead.`)) return;
                  void run(async () => {
                    await api(`/api/leads/${detail.id}`, { method: "DELETE" });
                    setDetail(null);
                    go("leads");
                  }, "Lead cleared", "ph ph-trash", "var(--st-overdue)");
                }}
              />
            )}
            {screen === "queue" && queue && <QueueView queue={queue} onOpen={openLead} onFollow={(id) => openModal("followup", id)} />}
            {screen === "perf" && dash && <PerfView staff={dash.staff} />}
            {screen === "reports" && (reports || dash) && <ReportsView dash={reports || dash!} />}
            {screen === "websites" && has("settings.manage") && <WebsitesView onToast={showToast} />}
            {screen === "integrations" && has("settings.manage") && (
              <IntegrationsPanel onToast={showToast} />
            )}
            {screen === "automations" && has("settings.manage") && (
              <AutomationsView onToast={showToast} />
            )}
            {screen === "setup" && has("settings.manage") && boot && (
              <SetupCenter
                boot={boot}
                roles={roleMatrix}
                onToast={showToast}
                onReload={loadBoot}
                onInvite={() => openModal("invite")}
                onToggleStaff={async (id, action) => { await api("/api/staff", { method: "PATCH", body: JSON.stringify({ staffId: id, action, strategy: "manager" }) }); await loadBoot(); }}
                onPerm={async (roleId, permissionKey, enabled) => { setRoleMatrix(await api("/api/roles", { method: "PATCH", body: JSON.stringify({ roleId, permissionKey, enabled }) })); }}
                onGo={(s) => go(s)}
                initialTab={setupTab}
              />
            )}
            {screen === "import" && has("leads.create") && <ImportWizard boot={boot || undefined} onToast={showToast} onGoLeads={() => go("leads")} />}
            {screen === "config" && boot && <ConfigView boot={boot} onToggle={async (id, active, kind) => { await api("/api/settings", { method: "PUT", body: JSON.stringify({ id, kind: kind || "category", active }) }); await loadBoot(); }} onAdd={() => openModal("config")} onSaveOrg={async (data) => { try { await api("/api/settings", { method: "PATCH", body: JSON.stringify(data) }); await loadBoot(); showToast("Settings saved"); } catch (e) { showToast((e as Error).message, "ph ph-warning", "var(--st-overdue)"); } }} />}
            {screen === "roles" && boot && <RolesView boot={boot} roles={roleMatrix} onInvite={() => openModal("invite")} onToggleStaff={async (id, action) => { await api("/api/staff", { method: "PATCH", body: JSON.stringify({ staffId: id, action, strategy: "manager" }) }); await loadBoot(); }} onToast={showToast} onPerm={async (roleId, permissionKey, enabled) => { setRoleMatrix(await api("/api/roles", { method: "PATCH", body: JSON.stringify({ roleId, permissionKey, enabled }) })); }} />}
            {screen === "audit" && (
              <AuditView
                items={audit}
                onClear={() => {
                  if (!window.confirm("Clear the activity log? This cannot be undone.")) return;
                  void run(async () => {
                    await api("/api/audit", { method: "DELETE" });
                    setAudit([]);
                  }, "Audit log cleared", "ph ph-trash", "var(--st-overdue)");
                }}
              />
            )}
          </main>
        </div>
      </div>

      {notifOpen && (
        <>
          <div onClick={() => setNotifOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(8,11,16,.35)", zIndex: 60, animation: "fadeIn .15s" }} />
          <div style={{ position: "fixed", top: 0, right: 0, bottom: 0, width: 360, background: "var(--surface)", borderLeft: "1px solid var(--border)", zIndex: 61, boxShadow: "var(--shadow-lg)", display: "flex", flexDirection: "column", animation: "slideUp .2s" }}>
            <div style={{ padding: "15px 18px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Notifications</span>
              <button onClick={async () => { await api("/api/notifications", { method: "POST" }); await loadNotifs(); }} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}>Mark all read</button>
            </div>
            <div className="cd-scroll" style={{ flex: 1, overflowY: "auto" }}>
              {notifs.map((n) => {
                const icon = n.type.includes("overdue") ? "ph-bold ph-warning-circle" : n.type.includes("converted") ? "ph ph-check-circle" : "ph ph-sparkle";
                const color = n.type.includes("overdue") ? "var(--st-overdue)" : n.type.includes("converted") ? "var(--st-converted)" : "var(--st-new)";
                return (
                  <div key={n.id} onClick={async () => {
                    if (n.unread) {
                      setNotifs((prev) => prev.map((x) => x.id === n.id ? { ...x, unread: false } : x));
                      await api("/api/notifications", { method: "PATCH", body: JSON.stringify({ id: n.id }) }).catch(() => loadNotifs());
                    }
                    if (n.leadId) openLead(n.leadId);
                  }} className="cd-notif" style={{ display: "flex", gap: 11, padding: "13px 18px", borderBottom: "1px solid var(--border)", cursor: "pointer", background: n.unread ? "color-mix(in oklab,var(--primary) 4%,transparent)" : "transparent" }}>
                    <span style={{ width: 30, height: 30, borderRadius: 8, display: "grid", placeItems: "center", flexShrink: 0, color, background: statusBg(color) }}><i className={icon} style={{ fontSize: 15 }} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 500 }}>{n.title}</div><div style={{ fontSize: 11.5, color: "var(--fg-2)", marginTop: 1 }}>{n.body}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)", marginTop: 3, fontFamily: MONO }}>{rel(n.createdAt)}</div></div>
                    {n.unread ? (
                      <button type="button" onClick={async (e) => {
                        e.stopPropagation();
                        setNotifs((prev) => prev.map((x) => x.id === n.id ? { ...x, unread: false } : x));
                        await api("/api/notifications", { method: "PATCH", body: JSON.stringify({ id: n.id }) }).catch(() => loadNotifs());
                      }} style={{ border: "none", background: "none", color: "var(--primary)", fontSize: 10.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", flexShrink: 0, marginTop: 2 }}>Mark read</button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {modal && (
        <div onClick={() => setModal(null)} style={{ position: "fixed", inset: 0, background: "rgba(8,11,16,.45)", zIndex: 70, display: "grid", placeItems: "center", padding: 24, animation: "fadeIn .15s" }}>
          <div onClick={(e) => e.stopPropagation()} className="cd-scroll" style={{ width: modal === "newlead" || modal === "dup" ? 560 : modal === "convert" || modal === "close" || modal === "assign" ? (modal === "convert" ? 480 : 440) : 520, maxWidth: "100%", maxHeight: "88vh", overflowY: "auto", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, boxShadow: "var(--shadow-lg)", animation: "pop .2s" }}>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
              <i className={modal === "convert" ? "ph ph-check-circle" : modal === "close" ? "ph ph-x-circle" : modal === "assign" ? "ph ph-user-switch" : modal === "appointment" ? "ph ph-calendar-plus" : "ph ph-phone"} style={{ color: modal === "convert" ? "var(--st-converted)" : modal === "close" ? "var(--st-overdue)" : "var(--primary)", fontSize: 18 }} />
              <span style={{ fontWeight: 700, fontSize: 15 }}>{modal === "followup" ? (form.fuId ? "Edit Follow-Up" : "Add Follow-Up") : modal === "convert" ? "Convert Lead" : modal === "assign" ? "Assign Lead" : modal === "close" ? "Close Lead" : modal === "appointment" ? "Schedule Appointment" : modal === "dup" ? "Possible duplicate" : modal === "edit" ? "Edit Lead" : modal === "config" ? "Add configuration" : modal === "invite" ? "Invite staff" : modal === "bulk" ? "Bulk action" : "New Lead"}</span>
              <button onClick={() => setModal(null)} style={{ marginLeft: "auto", width: 30, height: 30, border: "none", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg-2)", cursor: "pointer" }}><i className="ph ph-x" /></button>
            </div>
            <div style={{ padding: 20 }}>
              {modal === "followup" && modalLead && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 9, background: "var(--surface-2)", marginBottom: 16 }}>
                    <span style={{ width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: modalLead.assignee?.color || "var(--primary)" }}>{initials(modalLead.name)}</span>
                    <div><div style={{ fontWeight: 600, fontSize: 13 }}>{modalLead.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{modalLead.category?.name} · {form.fuId ? "Correct existing follow-up" : `Follow-up #${(modalLead.followUpCount || 0) + 1}`}</div></div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><label style={lbl}>Contact method</label><select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })} style={inp}>{boot?.contactMethods.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</select></div>
                    <div><label style={lbl}>Result</label><select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} style={inp}>{boot?.followUpResults.map((r) => <option key={r.name}>{r.name}</option>)}</select></div>
                  </div>
                  <div style={{ marginTop: 12 }}><label style={lbl}>Notes / feedback</label><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} placeholder="What was discussed…" style={{ ...inp, resize: "vertical" }} /></div>
                  {form.fuId ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                      <div><label style={lbl}>Date & time</label><input type="datetime-local" value={form.when || ""} onChange={(e) => setForm({ ...form, when: e.target.value })} style={inp} /></div>
                      <div><label style={lbl}>Next follow-up</label><input type="datetime-local" value={form.nextAt || ""} onChange={(e) => setForm({ ...form, nextAt: e.target.value })} style={inp} /></div>
                    </div>
                  ) : (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 12 }}>
                    <div><label style={lbl}>Next follow-up</label><select value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} style={inp}>{[{ v: "0", l: "Today" }, { v: "1", l: "Tomorrow" }, { v: "3", l: "In 3 days" }, { v: "7", l: "In 1 week" }, { v: "14", l: "In 2 weeks" }].map((n) => <option key={n.v} value={n.v}>{n.l}</option>)}</select></div>
                    <div><label style={lbl}>Status after</label><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} style={inp}>{(boot?.statuses.filter((s) => !s.isTerminal || s.key === "notconv").filter((s) => !modalLead.allowedTransitions || s.key === modalLead.status.key || modalLead.allowedTransitions.includes(s.key))).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
                  </div>
                  )}
                </>
              )}
              {modal === "convert" && <div><div style={{ textAlign: "center", padding: "4px 0 14px" }}><span style={{ width: 52, height: 52, borderRadius: "50%", display: "inline-grid", placeItems: "center", background: "color-mix(in oklab,var(--st-converted) 15%,transparent)", color: "var(--st-converted)" }}><i className="ph-bold ph-check-circle" style={{ fontSize: 26 }} /></span><div style={{ fontWeight: 600, marginTop: 10 }}>Mark {modalLead?.name} as Converted?</div><div style={{ fontSize: 12, color: "var(--fg-3)" }}>This updates the pipeline, analytics and staff performance.</div></div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}><div><label style={lbl}>Conversion date</label><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} style={inp} /></div><div><label style={lbl}>Value (revenue)</label><input value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} placeholder="e.g. 2400" style={inp} /></div></div>
                <div style={{ marginTop: 12 }}><label style={lbl}>Notes</label><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} style={{ ...inp, resize: "vertical" }} /></div></div>}
              {modal === "assign" && <div><div style={{ fontSize: 12.5, color: "var(--fg-2)", marginBottom: 12 }}>Assign this lead to a staff member. The change is recorded in the timeline and audit log.</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{boot?.staff.filter((s) => s.roleKey !== "owner").map((a) => { const cur = modalLead?.assignee?.id === a.id; return (
                  <button key={a.id} onClick={() => run(async () => { await api(`/api/leads/${modalLeadId}/assign`, { method: "POST", body: JSON.stringify({ assignedUserId: a.id }) }); }, "Lead reassigned to " + a.name, "ph ph-user-switch", "var(--primary)")} className="cd-rolebtn" style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 12px", border: `1px solid ${cur ? "var(--primary)" : "var(--border)"}`, borderRadius: 9, background: cur ? "var(--primary-soft)" : "var(--surface)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                    <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: a.color }}>{initials(a.name)}</span>
                    <div style={{ flex: 1 }}><div style={{ fontWeight: 600, fontSize: 12.5 }}>{a.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{a.role} · {a.leads} active</div></div>
                    {cur && <span style={{ fontSize: 10.5, color: "var(--primary)", fontWeight: 600 }}>Current</span>}
                  </button>
                ); })}</div></div>}
              {modal === "close" && <div><div style={{ fontSize: 12.5, color: "var(--fg-2)", marginBottom: 12 }}>Closing {modalLead?.name}. A reason is required and preserved in history. Admins can reopen later.</div>
                <label style={lbl}>Close reason</label><select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} style={inp}>{boot?.closeReasons.map((r) => <option key={r.name}>{r.name}</option>)}</select></div>}
              {modal === "appointment" && <div>
                <label style={lbl}>Date & time</label><input type="datetime-local" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} style={inp} />
                <div style={{ marginTop: 12 }}><label style={lbl}>Notes</label><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} style={{ ...inp, resize: "vertical" }} /></div>
              </div>}
              {modal === "newlead" && <div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div><label style={lbl}>Full name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Jordan Blake" style={inp} /></div>
                  <div><label style={lbl}>Phone</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 …" style={inp} /></div>
                  <div><label style={lbl}>Email</label><input type="text" name="lead-email" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@email.com" style={inp} /></div>
                  <div><label style={lbl}>Category</label><select value={form.cat} onChange={(e) => setForm({ ...form, cat: e.target.value })} style={inp}>{boot?.categories.filter(c => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                  <div><label style={lbl}>Source</label><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} style={inp}>{boot?.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                  <div><label style={lbl}>Assign to</label><select value={form.staff} onChange={(e) => setForm({ ...form, staff: e.target.value })} style={inp}>{boot?.staff.filter(s => s.roleKey !== "owner").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                </div>
                {boot?.customFields?.map((cf) => (
                  <div key={cf.id} style={{ marginTop: 12 }}><label style={lbl}>{cf.name}</label>
                    {cf.fieldType === "textarea" ? <textarea value={form["cf_"+cf.id] || ""} onChange={(e) => setForm({ ...form, ["cf_"+cf.id]: e.target.value })} rows={2} style={{ ...inp, resize: "vertical" }} />
                    : cf.fieldType === "select" ? <select value={form["cf_"+cf.id] || ""} onChange={(e) => setForm({ ...form, ["cf_"+cf.id]: e.target.value })} style={inp}>{cf.options.map((o) => <option key={o}>{o}</option>)}</select>
                    : <input type={cf.fieldType === "number" ? "number" : cf.fieldType === "date" ? "date" : cf.fieldType === "email" ? "email" : "text"} value={form["cf_"+cf.id] || ""} onChange={(e) => setForm({ ...form, ["cf_"+cf.id]: e.target.value })} style={inp} />}
                  </div>
                ))}
              </div>}
              {modal === "edit" && <div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div><label style={lbl}>Full name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inp} /></div>
                  <div><label style={lbl}>Phone</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={inp} /></div>
                  <div><label style={lbl}>Email</label><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={inp} /></div>
                  <div><label style={lbl}>Priority</label><select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} style={inp}>{["Low","Normal","High","Urgent"].map((p) => <option key={p}>{p}</option>)}</select></div>
                  <div><label style={lbl}>Category</label><select value={form.cat} onChange={(e) => setForm({ ...form, cat: e.target.value })} style={inp}>{boot?.categories.filter(c => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
                  <div><label style={lbl}>Source</label><select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} style={inp}>{boot?.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
                </div>
                <div style={{ marginTop: 12 }}><label style={lbl}>Message</label><textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} rows={3} style={{ ...inp, resize: "vertical" }} /></div>
              </div>}
              {modal === "config" && <div>
                <label style={lbl}>Type</label>
                <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} style={inp}>
                  <option value="category">Category</option>
                  <option value="source">Source</option>
                  <option value="status">Status</option>
                  <option value="method">Contact method</option>
                  <option value="custom_field">Custom field</option>
                </select>
                <div style={{ marginTop: 12 }}><label style={lbl}>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inp} /></div>
                {(form.kind === "category" || form.kind === "status") && <div style={{ marginTop: 12 }}><label style={lbl}>Color</label><input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} style={inp} /></div>}
                {form.kind === "custom_field" && <div style={{ marginTop: 12 }}><label style={lbl}>Field type</label><select value={form.fieldType || "text"} onChange={(e) => setForm({ ...form, fieldType: e.target.value })} style={inp}>{["text","number","email","phone","date","select","multiselect","checkbox","textarea"].map((t) => <option key={t}>{t}</option>)}</select></div>}
              </div>}
              {modal === "invite" && <div>
                <div><label style={lbl}>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={inp} /></div>
                <div style={{ marginTop: 12 }}><label style={lbl}>Email</label><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={inp} /></div>
                <div style={{ marginTop: 12 }}><label style={lbl}>Role</label><select value={form.roleKey} onChange={(e) => setForm({ ...form, roleKey: e.target.value })} style={inp}><option value="staff">Sales Agent</option><option value="admin">Manager</option><option value="viewer">Viewer</option></select></div>
              </div>}
              {modal === "bulk" && <div>
                <label style={lbl}>Action</label>
                <select value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} style={inp}>
                  {has("leads.assign") && <option value="assign">Assign</option>}
                  {has("leads.edit") && <option value="status">Set status</option>}
                  {has("leads.edit") && <option value="tag">Add tag</option>}
                  {has("leads.edit") && <option value="close">Close</option>}
                  {(has("leads.delete") || has("leads.edit")) && <option value="archive">Archive</option>}
                </select>
                {form.action === "assign" && <div style={{ marginTop: 12 }}><label style={lbl}>Staff</label><select value={form.assignedUserId} onChange={(e) => setForm({ ...form, assignedUserId: e.target.value })} style={inp}>{boot?.staff.filter(s => s.roleKey !== "owner").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
                {form.action === "status" && <div style={{ marginTop: 12 }}><label style={lbl}>Status</label><select value={form.statusKey} onChange={(e) => setForm({ ...form, statusKey: e.target.value })} style={inp}>{boot?.statuses.filter(s => !s.isTerminal).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>}
                {form.action === "close" && <div style={{ marginTop: 12 }}><label style={lbl}>Reason</label><select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} style={inp}>{boot?.closeReasons.map((r) => <option key={r.name}>{r.name}</option>)}</select></div>}
                {form.action === "tag" && <div style={{ marginTop: 12 }}><label style={lbl}>Tag</label><input value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })} style={inp} /></div>}
              </div>}
              {modal === "dup" && <div>
                <div style={{ display: "flex", gap: 10, padding: "11px 13px", borderRadius: 9, background: "color-mix(in oklab,var(--st-followup) 14%,transparent)", border: "1px solid color-mix(in oklab,var(--st-followup) 40%,transparent)", marginBottom: 14 }}>
                  <i className="ph-bold ph-warning" style={{ color: "var(--st-followup)", marginTop: 1 }} />
                  <div style={{ fontSize: 12 }}><div style={{ fontWeight: 600, color: "var(--st-followup)" }}>Possible duplicate</div><div style={{ color: "var(--fg-2)", marginTop: 2 }}>This contact already exists. Choose how to continue.</div></div>
                </div>
                {dupHit?.map((d) => (
                  <div key={d.id} style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 9, marginBottom: 8 }}>
                    <div style={{ fontWeight: 600 }}>{d.name} <span className="cd-mono" style={{ color: "var(--fg-3)", fontWeight: 400 }}>{d.publicId}</span></div>
                    <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 4, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button onClick={() => openLead(d.id)} style={{ ...chipBtn }}>View existing</button>
                      <button onClick={() => run(async () => { await api("/api/leads", { method: "POST", body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone, categoryId: form.cat, sourceId: form.source, assignedUserId: form.staff, addInquiryToId: d.id }) }); }, "Inquiry added to existing lead") } style={chipBtn}>Add inquiry</button>
                    </div>
                  </div>
                ))}
                <button onClick={() => run(async () => { await api("/api/leads", { method: "POST", body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone, categoryId: form.cat, sourceId: form.source, assignedUserId: form.staff, forceCreate: true }) }); }, "Lead created and assigned")} style={{ ...chipBtn, marginTop: 6 }}>Create new anyway</button>
              </div>}

              {modal !== "dup" && modal !== "assign" && (
                <div style={{ display: "flex", gap: 10, marginTop: 20, justifyContent: "flex-end" }}>
                  <button onClick={() => setModal(null)} style={{ padding: "9px 16px", border: "1px solid var(--border-2)", borderRadius: 9, background: "var(--surface)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 500 }}>Cancel</button>
                  <button disabled={busy} onClick={() => {
                    if (modal === "followup") run(async () => {
                      if (form.fuId) {
                        await api(`/api/leads/${modalLeadId}/follow-ups`, { method: "PATCH", body: JSON.stringify({ followUpId: form.fuId, method: form.method, result: form.result, notes: form.notes, followUpAt: form.when || undefined, nextFollowUpAt: form.nextAt || null }) });
                      } else {
                        await api(`/api/leads/${modalLeadId}/follow-ups`, { method: "POST", body: JSON.stringify({ method: form.method, result: form.result, notes: form.notes, next: form.next, statusKey: form.status }) });
                      }
                    }, form.fuId ? "Follow-up updated" : "Follow-up recorded");
                    if (modal === "convert") run(async () => { await api(`/api/leads/${modalLeadId}/convert`, { method: "POST", body: JSON.stringify({ value: form.value, notes: form.notes, convertedAt: form.date }) }); }, (modalLead?.name || "Lead") + " marked as converted 🎉");
                    if (modal === "close") run(async () => { await api(`/api/leads/${modalLeadId}/close`, { method: "POST", body: JSON.stringify({ reason: form.reason }) }); }, "Lead closed", "ph ph-x-circle", "var(--st-closed)");
                    if (modal === "appointment") run(async () => { await api(`/api/leads/${modalLeadId}/appointments`, { method: "POST", body: JSON.stringify({ scheduledAt: form.when, notes: form.notes }) }); }, "Appointment scheduled", "ph ph-calendar-plus", "var(--st-appt)");
                    if (modal === "newlead") run(async () => { await api("/api/leads", { method: "POST", body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone, categoryId: form.cat, sourceId: form.source, assignedUserId: form.staff, customValues: (boot?.customFields || []).map((cf) => ({ customFieldId: cf.id, value: form["cf_"+cf.id] || "" })).filter((v) => v.value) }) }); }, "Lead created and assigned");
                    if (modal === "edit") run(async () => { await api(`/api/leads/${modalLeadId}`, { method: "PATCH", body: JSON.stringify({ name: form.name, email: form.email, phone: form.phone, categoryId: form.cat, sourceId: form.source, priority: form.priority, message: form.message }) }); }, "Lead updated");
                    if (modal === "config") run(async () => { await api("/api/settings", { method: "POST", body: JSON.stringify({ kind: form.kind, name: form.name, color: form.color, icon: form.icon, fieldType: form.fieldType }) }); await loadBoot(); }, "Configuration saved");
                    if (modal === "invite") run(async () => { const r = await api<{ previewUrl?: string; mailSent?: boolean }>( "/api/staff", { method: "POST", body: JSON.stringify({ name: form.name, email: form.email, roleKey: form.roleKey }) }); await loadBoot(); if (r.previewUrl) showToast("Invite created — set-password link logged in development"); }, "Staff invited");
                    if (modal === "bulk") run(async () => { const ids = Object.keys(selected).filter((k) => selected[k]); await api("/api/leads/bulk", { method: "POST", body: JSON.stringify({ ids, action: form.action, assignedUserId: form.assignedUserId, statusKey: form.statusKey, reason: form.reason, tag: form.tag }) }); setSelected({}); }, `${Object.keys(selected).filter((k) => selected[k]).length} leads updated`);
                  }} style={{ padding: "9px 18px", border: "none", borderRadius: 9, background: modal === "convert" ? "var(--st-converted)" : modal === "close" ? "var(--st-overdue)" : "var(--primary)", color: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600 }}>{busy ? "Saving…" : modal === "followup" ? (form.fuId ? "Save correction" : "Save Follow-Up") : modal === "convert" ? "Confirm Conversion" : modal === "close" ? "Close Lead" : modal === "appointment" ? "Schedule" : modal === "edit" ? "Save changes" : modal === "config" ? "Add" : modal === "invite" ? "Send invite" : modal === "bulk" ? "Apply" : "Create Lead"}</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)", zIndex: 90, display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderRadius: 10, background: "var(--fg)", color: "var(--bg)", boxShadow: "var(--shadow-lg)", fontSize: 12.5, fontWeight: 500, animation: "slideUp .25s" }}>
          <i className={toast.icon} style={{ color: toast.color, fontSize: 16 }} />{toast.msg}
        </div>
      )}
    </div>
  );
}

const chipBtn: React.CSSProperties = { padding: "6px 11px", border: "1px solid var(--border-2)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" };
const card: React.CSSProperties = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "var(--shadow)" };

function OwnerDash({ dash, onOpen, onPerf }: { dash: Dash; onOpen: (id: string) => void; onPerf: () => void }) {
  const c = dash.counts;
  const kpis = [
    ["Total Leads", String(c.total), "ph-users-three", "var(--primary)", `+${c.today} today`, true],
    ["New Leads", String(c.newLeads), "ph-sparkle", "var(--st-new)", `${c.week} this week`, true],
    ["Follow-Ups Due", String(c.dueToday), "ph-list-checks", "var(--st-followup)", "due today", null],
    ["Overdue", String(c.overdue), "ph-warning-circle", "var(--st-overdue)", "needs action", false],
    ["Appointments", String(c.appointments), "ph-calendar-check", "var(--st-appt)", `${c.appointmentsThisWeek || 0} this week`, true],
    ["Converted", String(c.converted), "ph-check-circle", "var(--st-converted)", `${dash.rates.conversion}%`, true],
  ] as const;
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <div className="cd-kpi-grid" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(148px, 1fr))", gap: 12 }}>
        {kpis.map((k) => (
          <div key={k[0]} style={{ ...card, padding: "14px 15px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 11.5, color: "var(--fg-2)", fontWeight: 500 }}>{k[0]}</span><i className={"ph " + k[2]} style={{ fontSize: 16, color: k[3] }} /></div>
            <div style={{ fontSize: 25, fontWeight: 700, letterSpacing: "-.02em", marginTop: 8, fontFamily: MONO }}>{k[1]}</div>
            <div style={{ fontSize: 11, marginTop: 3, color: k[5] === null ? "var(--fg-3)" : k[5] ? "var(--st-converted)" : "var(--st-overdue)", display: "flex", alignItems: "center", gap: 3 }}><i className={k[5] === null ? "ph ph-minus" : k[5] ? "ph-bold ph-trend-up" : "ph-bold ph-trend-down"} />{k[4]}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={{ ...card, padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}><div><div style={{ fontWeight: 600, fontSize: 14 }}>Leads over time</div><div style={{ fontSize: 11.5, color: "var(--fg-3)" }}>Daily intake · last 14 days</div></div><div style={{ fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{dash.leadsTrendTotal} total</div></div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 150 }}>
            {dash.leadsTrend.map((b, i) => (
              <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }} title={`${b.value} leads`}>
                <div style={{ width: "100%", borderRadius: "5px 5px 0 0", background: i >= dash.leadsTrend.length - 3 ? "var(--primary)" : "color-mix(in oklab,var(--primary) 45%,transparent)", height: `${Math.max(b.h, 3)}%`, minHeight: 3, transformOrigin: "bottom", animation: "grow .5s ease-out" }} />
                <span style={{ fontSize: 9, color: "var(--fg-3)", fontFamily: MONO }}>{b.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ ...card, padding: 18 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 2 }}>Conversion funnel</div>
          <div style={{ fontSize: 11.5, color: "var(--fg-3)", marginBottom: 14 }}>Pipeline health this period</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {dash.funnel.map((f, i) => (
              <div key={f.name}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}><span style={{ color: "var(--fg-2)" }}>{f.name}</span><span style={{ fontFamily: MONO, fontWeight: 600 }}>{f.count} <span style={{ color: "var(--fg-3)", fontWeight: 400 }}>· {f.pct}%</span></span></div>
                <div style={{ height: 9, borderRadius: 6, background: "var(--surface-3)", overflow: "hidden" }}><div style={{ height: "100%", borderRadius: 6, background: FUNNEL_COLORS[i], width: `${f.pct}%`, transformOrigin: "left", animation: "grow .6s ease-out" }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="cd-triple-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 12 }}>Lead source performance</div>
          {dash.sourceRows.slice(0, 5).map((s) => (
            <div key={s.name} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 11 }}>
              <span style={{ width: 78, fontSize: 12, color: "var(--fg-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flexShrink: 0 }}>{s.name}</span>
              <div style={{ flex: 1, height: 7, borderRadius: 5, background: "var(--surface-3)", overflow: "hidden" }}><div style={{ height: "100%", background: "var(--primary)", width: `${s.width}%`, borderRadius: 5 }} /></div>
              <span style={{ fontFamily: MONO, fontSize: 11, width: 64, textAlign: "right", color: "var(--fg-2)" }}>{s.leads} · {s.cr}%</span>
            </div>
          ))}
        </div>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 12 }}>Category performance</div>
          {dash.categoryRows.slice(0, 5).map((c) => (
            <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 11 }}>
              <span style={{ width: 9, height: 9, borderRadius: 3, flexShrink: 0, background: c.color }} />
              <span style={{ flex: 1, fontSize: 12, color: "var(--fg-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.name}</span>
              <span style={{ fontFamily: MONO, fontSize: 11, color: "var(--fg-3)" }}>{c.leads}</span>
              <span style={{ fontFamily: MONO, fontSize: 11, fontWeight: 600, width: 34, textAlign: "right", color: c.cr >= 40 ? "var(--st-converted)" : c.cr >= 20 ? "var(--st-followup)" : "var(--fg-3)" }}>{c.cr}%</span>
            </div>
          ))}
        </div>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}><span style={{ fontWeight: 600, fontSize: 13.5 }}>Top staff</span><button onClick={onPerf} style={{ border: "none", background: "none", color: "var(--primary)", fontSize: 11.5, cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}>View all →</button></div>
          {dash.staff.slice(0, 4).map((s) => (
            <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
              <span style={{ width: 28, height: 28, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 10, fontWeight: 600, flexShrink: 0, background: s.color }}>{initials(s.name)}</span>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)" }}>{s.assigned} assigned · {s.converted} converted</div></div>
              <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 600, color: "var(--st-converted)" }}>{s.cr}%</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}><i className="ph-bold ph-warning-circle" style={{ color: "var(--st-overdue)" }} /><span style={{ fontWeight: 600, fontSize: 13.5 }}>Needs attention</span><span style={{ marginLeft: "auto", fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{c.overdue} leads</span></div>
          {dash.attention.map((a) => (
            <div key={a.id} onClick={() => onOpen(a.id)} className="cd-hit" style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 16px", borderBottom: "1px solid var(--border)", cursor: "pointer" }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: "var(--st-overdue)", animation: "pulse 2s infinite" }} />
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 500 }}>{a.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{a.category?.name} · {a.assignee?.name}</div></div>
              <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 6, color: "var(--st-overdue)", background: statusBg("var(--st-overdue)") }}>Overdue</span>
            </div>
          ))}
        </div>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}><i className="ph ph-clock-counter-clockwise" style={{ color: "var(--fg-2)" }} /><span style={{ fontWeight: 600, fontSize: 13.5 }}>Recent activity</span></div>
          <div className="cd-scroll" style={{ maxHeight: 268, overflowY: "auto" }}>
            {dash.recentActivity.map((r, i) => {
              const m = EMAP[r.type] || ["ph ph-circle", "var(--fg-2)"];
              return (
                <div key={i} style={{ display: "flex", gap: 11, padding: "10px 16px", borderBottom: "1px solid var(--border)" }}>
                  <span style={{ width: 26, height: 26, borderRadius: 7, display: "grid", placeItems: "center", flexShrink: 0, color: m[1], background: statusBg(m[1]) }}><i className={m[0]} style={{ fontSize: 14 }} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12 }}><span style={{ fontWeight: 600 }}>{r.actor}</span> {r.title.toLowerCase()}{r.lead ? ` · ${r.lead}` : ""}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)" }}>{rel(r.when)}</div></div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function StaffDash({ dash, meId, onOpen, onFollow }: { dash: Dash; meId: string; onOpen: (id: string) => void; onFollow: (id: string) => void }) {
  const mine = dash.staff.find((s) => s.id === meId);
  const c = dash.counts;
  const kpis = [
    ["My New Leads", c.newLeads, "ph-sparkle", "var(--st-new)"],
    ["Due Today", c.dueToday, "ph-list-checks", "var(--st-followup)"],
    ["Overdue", c.overdue, "ph-warning-circle", "var(--st-overdue)"],
    ["Appointments", c.appointments, "ph-calendar-check", "var(--st-appt)"],
    ["Converted", c.converted, "ph-check-circle", "var(--st-converted)"],
    ["Active", c.total - c.converted - c.closed - c.notConverted, "ph-users-three", "var(--primary)"],
  ];
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <div className="cd-kpi-grid" style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(148px, 1fr))", gap: 12 }}>
        {kpis.map((k) => (
          <div key={k[0]} style={{ ...card, padding: "14px 15px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 11.5, color: "var(--fg-2)", fontWeight: 500 }}>{k[0]}</span><i className={"ph " + k[2]} style={{ fontSize: 16, color: String(k[3]) }} /></div>
            <div style={{ fontSize: 25, fontWeight: 700, letterSpacing: "-.02em", marginTop: 8, fontFamily: MONO }}>{k[1]}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}><i className="ph-bold ph-fire" style={{ color: "var(--st-interested)" }} /><span style={{ fontWeight: 600, fontSize: 13.5 }}>Today&apos;s Priority</span><span style={{ marginLeft: "auto", fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{dash.attention.length}</span></div>
          {dash.attention.map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", flexShrink: 0, background: a.overdue ? "var(--st-overdue)" : "var(--st-followup)" }} />
              <div onClick={() => onOpen(a.id)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}><div style={{ fontSize: 12.5, fontWeight: 600 }}>{a.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{a.category?.name} · {a.overdue ? "Overdue" : "Due today"}</div></div>
              <button onClick={() => window.open("tel:" + (a.phone || ""))} title="Call" style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--st-converted)", cursor: "pointer" }}><i className="ph ph-phone" /></button>
              <button onClick={() => onFollow(a.id)} title="Add follow-up" style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--primary)", cursor: "pointer" }}><i className="ph ph-plus" /></button>
            </div>
          ))}
        </div>
        <div style={{ ...card, padding: 16 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 14 }}>My Performance</div>
          {[["Contacted", mine?.contacted || 0, "var(--fg)"], ["Appointments", mine?.appointments || 0, "var(--st-appt)"], ["Converted", mine?.converted || 0, "var(--st-converted)"], ["Conversion rate", (mine?.cr || 0) + "%", "var(--st-converted)"], ["Overdue", mine?.overdue || 0, mine?.overdue ? "var(--st-overdue)" : "var(--fg)"]].map((p) => (
            <div key={String(p[0])} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <span style={{ fontSize: 12.5, color: "var(--fg-2)" }}>{p[0]}</span>
              <span style={{ fontFamily: MONO, fontWeight: 600, fontSize: 13, color: String(p[2]) }}>{p[1]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function LeadsTable({ leads, filters, setFilters, boot, selected, setSelected, sortCol, sortDir, setSort, page, pages, setPage, onOpen, onBulk, onSaveFilter, onDeleteFilter, canClear, onClearLead }: {
  leads: { data: LeadRow[]; total: number; page: number; pageCount: number } | null;
  filters: typeof emptyFilters;
  setFilters: (f: typeof emptyFilters) => void; boot: Bootstrap;
  selected: Record<string, boolean>; setSelected: (s: Record<string, boolean>) => void;
  sortCol: string; sortDir: string; setSort: (c: string) => void;
  page: number; pages: number; setPage: (n: number) => void;
  onOpen: (id: string) => void; onBulk: (a: string) => void;
  onSaveFilter: (name: string) => void; onDeleteFilter: (id: string) => void;
  canClear?: boolean; onClearLead?: (id: string, name: string) => void;
}) {
  const [saveName, setSaveName] = useState("Today's Hot Leads");
  const slice = leads?.data || [];
  const selCount = Object.keys(selected).filter((k) => selected[k]).length;
  const allSelected = slice.length > 0 && slice.every((l) => selected[l.id]);
  const cols = [{ l: "Lead", k: "name" }, { l: "Email" }, { l: "Phone" }, { l: "Category" }, { l: "Website" }, { l: "Form" }, { l: "Source" }, { l: "Status" }, { l: "Assigned" }, { l: "Last contact" }, { l: "Next follow-up", k: "next" }, { l: "FU", k: "fu" }];
  const cf = (boot.customFields || []).find((f) => f.id === filters.cfId);
  const sel = (v: string, on: (v: string) => void, opts: { v: string; l: string }[]) => (
    <select value={v} onChange={(e) => on(e.target.value)} style={{ padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontSize: 12, fontFamily: "inherit", cursor: "pointer" }}>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
  );
  const hasActive = Boolean(filters.status || filters.category || filters.staff || filters.source || filters.website || filters.flag || filters.priority || filters.date || filters.cfId);
  const pageNums = (() => {
    if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
    const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
    return [...set].sort((a, b) => a - b);
  })();
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {sel(filters.status, (v) => setFilters({ ...filters, status: v }), [{ v: "", l: "All statuses" }, ...boot.statuses.map((s) => ({ v: s.key, l: s.name }))])}
        {sel(filters.category, (v) => setFilters({ ...filters, category: v }), [{ v: "", l: "All categories" }, ...boot.categories.map((c) => ({ v: c.id, l: c.name }))])}
        {sel(filters.staff, (v) => setFilters({ ...filters, staff: v }), [{ v: "", l: "All staff" }, ...boot.staff.map((s) => ({ v: s.id, l: s.name }))])}
        {sel(filters.source, (v) => setFilters({ ...filters, source: v }), [{ v: "", l: "All sources" }, ...boot.sources.map((s) => ({ v: s.id, l: s.name }))])}
        {sel(filters.website, (v) => setFilters({ ...filters, website: v }), [{ v: "", l: "All sites" }, { v: "none", l: "No website" }, ...(boot.websites || []).map((w) => ({ v: w.id, l: w.name }))])}
        {sel(filters.priority, (v) => setFilters({ ...filters, priority: v }), [{ v: "", l: "All priorities" }, { v: "Urgent", l: "Urgent" }, { v: "High", l: "High" }, { v: "Normal", l: "Normal" }, { v: "Low", l: "Low" }])}
        {sel(filters.date, (v) => setFilters({ ...filters, date: v }), [{ v: "", l: "Any date" }, { v: "today", l: "Created today" }, { v: "7d", l: "Last 7 days" }, { v: "30d", l: "Last 30 days" }])}
        {sel(filters.flag, (v) => setFilters({ ...filters, flag: v }), [{ v: "", l: "Any state" }, { v: "overdue", l: "Overdue" }, { v: "today", l: "Due today" }, { v: "converted", l: "Converted" }])}
        {(boot.customFields || []).length > 0 && sel(filters.cfId, (v) => setFilters({ ...filters, cfId: v, cfValue: "" }), [{ v: "", l: "Custom field" }, ...(boot.customFields || []).map((f) => ({ v: f.id, l: f.name }))])}
        {cf && (cf.fieldType === "select" || cf.fieldType === "multiselect") && sel(filters.cfValue, (v) => setFilters({ ...filters, cfValue: v }), [{ v: "", l: "Any value" }, ...cf.options.map((o) => ({ v: o, l: o }))])}
        {cf && cf.fieldType === "checkbox" && sel(filters.cfValue, (v) => setFilters({ ...filters, cfValue: v }), [{ v: "", l: "Any" }, { v: "true", l: "Yes" }, { v: "false", l: "No" }])}
        {cf && !["select", "multiselect", "checkbox"].includes(cf.fieldType) && (
          <input value={filters.cfValue} onChange={(e) => setFilters({ ...filters, cfValue: e.target.value })} placeholder={cf.name} type={cf.fieldType === "number" ? "number" : cf.fieldType === "date" ? "date" : cf.fieldType === "email" ? "email" : "text"} style={{ padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontSize: 12, fontFamily: "inherit", minWidth: 140 }} />
        )}
        {hasActive ? <button onClick={() => setFilters({ ...emptyFilters })} style={{ padding: "7px 11px", border: "1px dashed var(--border-2)", borderRadius: 8, background: "none", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}><i className="ph ph-x" style={{ fontSize: 11 }} /> Clear</button> : null}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Filter name" style={{ padding: "7px 10px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg)", fontSize: 12, fontFamily: "inherit", width: 150 }} />
          <button type="button" onClick={() => onSaveFilter(saveName.trim() || "Untitled filter")} style={{ padding: "7px 11px", border: "1px solid var(--primary)", borderRadius: 8, background: "var(--primary-soft)", color: "var(--primary)", fontSize: 12, cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>Save Filter</button>
          <span style={{ fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{leads?.total || 0} leads</span>
          {canClear ? <button type="button" onClick={() => onBulk("archive-filtered")} disabled={!leads?.total} className="cd-closebtn" style={{ padding: "7px 11px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--st-overdue)", fontSize: 12, cursor: leads?.total ? "pointer" : "default", fontFamily: "inherit", fontWeight: 600, opacity: leads?.total ? 1 : 0.45 }}><i className="ph ph-trash" /> Clear list</button> : null}
          <button onClick={() => onBulk("export")} className="cd-export" style={{ padding: "7px 11px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}><i className="ph ph-download-simple" /> Export</button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
        <span style={{ fontSize: 11, color: "var(--fg-3)" }}>Saved:</span>
        {(boot.savedFilters || []).length === 0 ? <span style={{ fontSize: 11.5, color: "var(--fg-3)" }}>None yet — set filters above and click Save Filter</span> : null}
        {(boot.savedFilters || []).map((sf) => {
          const q = { ...emptyFilters, ...(sf.query || {}), flag: sf.query?.flag || sf.flag || "" };
          const active = JSON.stringify({ ...filters, flag: filters.flag }) === JSON.stringify(q) || (filters.flag && filters.flag === (sf.query?.flag || sf.flag) && !filters.status && !filters.cfId);
          return (
            <span key={sf.id} style={{ display: "inline-flex", alignItems: "center", gap: 0, border: `1px solid ${active ? "var(--primary)" : "var(--border)"}`, borderRadius: 20, background: active ? "var(--primary-soft)" : "var(--surface)", overflow: "hidden" }}>
              <button type="button" onClick={() => setFilters(active ? { ...emptyFilters } : { ...emptyFilters, ...q })} style={{ padding: "5px 8px 5px 11px", border: "none", background: "none", color: active ? "var(--primary)" : "var(--fg-2)", fontSize: 11.5, cursor: "pointer", fontFamily: "inherit", fontWeight: 500 }}><i className="ph ph-bookmark-simple" style={{ fontSize: 11 }} /> {sf.name}</button>
              <button type="button" title="Remove saved filter" onClick={(e) => { e.stopPropagation(); onDeleteFilter(sf.id); }} style={{ width: 22, height: 22, marginRight: 4, border: "none", borderRadius: "50%", background: "transparent", color: "var(--fg-3)", cursor: "pointer" }}><i className="ph ph-x" style={{ fontSize: 10 }} /></button>
            </span>
          );
        })}
      </div>
      {selCount > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", marginBottom: 10, border: "1px solid var(--primary)", borderRadius: 10, background: "var(--primary-soft)", animation: "slideUp .2s" }}>
          <span style={{ fontWeight: 600, fontSize: 12.5, color: "var(--primary)" }}>{selCount} selected</span>
          <button onClick={() => onBulk("assign")} style={chipBtn}><i className="ph ph-user-switch" /> Assign</button>
          <button onClick={() => onBulk("status")} style={chipBtn}><i className="ph ph-tag" /> Set status</button>
          <button onClick={() => onBulk("close")} style={{ ...chipBtn, color: "var(--st-overdue)" }}><i className="ph ph-x-circle" /> Close</button>
          {canClear && <button onClick={() => onBulk("archive")} style={{ ...chipBtn, color: "var(--st-overdue)" }}><i className="ph ph-trash" /> Clear leads</button>}
          <button onClick={() => setSelected({})} style={{ marginLeft: "auto", border: "none", background: "none", color: "var(--fg-3)", cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>Deselect</button>
        </div>
      )}
      <div style={{ ...card, overflow: "hidden" }}>
        <div className="cd-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1280 }}>
            <thead><tr style={{ background: "var(--surface-2)" }}>
              <th style={{ width: 38, padding: "9px 0 9px 14px", textAlign: "left" }}><input type="checkbox" checked={allSelected} onChange={() => { const next = { ...selected }; slice.forEach((l) => { if (allSelected) delete next[l.id]; else next[l.id] = true; }); setSelected(next); }} style={{ cursor: "pointer", accentColor: "var(--primary)" }} /></th>
              {cols.map((c) => (
                <th key={c.l} onClick={() => c.k && setSort(c.k)} style={{ padding: "9px 12px", textAlign: "left", fontSize: 10.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--fg-3)", whiteSpace: "nowrap", cursor: c.k ? "pointer" : "default", userSelect: "none" }}>{c.l} {c.k ? <i className={sortCol === c.k ? (sortDir === "asc" ? "ph-bold ph-caret-up" : "ph-bold ph-caret-down") : "ph ph-arrows-down-up"} style={{ fontSize: 11, color: "var(--primary)" }} /> : null}</th>
              ))}
              {canClear ? <th style={{ width: 44, padding: "9px 8px", textAlign: "center", fontSize: 10.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--fg-3)" }}>Clear</th> : null}
              <th style={{ width: 40 }} />
            </tr></thead>
            <tbody>
              {slice.map((l) => (
                <tr key={l.id} className="cd-row" style={{ borderTop: "1px solid var(--border)", background: selected[l.id] ? "var(--primary-soft)" : "transparent" }}>
                  <td style={{ padding: "9px 0 9px 14px" }}><input type="checkbox" checked={!!selected[l.id]} onChange={() => setSelected({ ...selected, [l.id]: !selected[l.id] })} style={{ cursor: "pointer", accentColor: "var(--primary)" }} /></td>
                  <td onClick={() => onOpen(l.id)} style={{ padding: "9px 12px", cursor: "pointer" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                      <span style={{ width: 28, height: 28, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 10, fontWeight: 600, flexShrink: 0, background: l.assignee?.color || "var(--primary)" }}>{initials(l.name)}</span>
                      <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>{l.name}{l.priority === "Urgent" ? <i className="ph-bold ph-warning" style={{ color: "var(--pr-urgent)", fontSize: 12 }} title="Urgent" /> : null}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)", fontFamily: MONO }}>{l.publicId}</div></div>
                    </div>
                  </td>
                  <td style={{ padding: "9px 12px", fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.email || "—"}</td>
                  <td style={{ padding: "9px 12px", fontFamily: MONO, fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.phone}</td>
                  <td style={{ padding: "9px 12px" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--fg-2)" }}><span style={{ width: 8, height: 8, borderRadius: 3, background: l.category?.color }} />{l.category?.name}</span></td>
                  <td style={{ padding: "9px 12px", fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.website?.name || "—"}</td>
                  <td style={{ padding: "9px 12px", fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.form?.name || "—"}</td>
                  <td style={{ padding: "9px 12px", fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.source?.name}</td>
                  <td style={{ padding: "9px 12px" }}><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 20, color: l.status.color, background: statusBg(l.status.color), whiteSpace: "nowrap" }}><i className={l.status.icon} style={{ fontSize: 11 }} />{l.status.name}</span></td>
                  <td style={{ padding: "9px 12px" }}>{l.assignee ? <div style={{ display: "flex", alignItems: "center", gap: 7 }}><span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 9, fontWeight: 600, flexShrink: 0, background: l.assignee.color }}>{initials(l.assignee.name)}</span><span style={{ fontSize: 11.5, color: "var(--fg-2)", whiteSpace: "nowrap" }}>{l.assignee.name.split(" ")[0]}</span></div> : "—"}</td>
                  <td style={{ padding: "9px 12px", fontSize: 11, color: "var(--fg-3)", whiteSpace: "nowrap" }}>{rel(l.lastContactAt)}</td>
                  <td style={{ padding: "9px 12px" }}><span style={{ fontSize: 11, fontWeight: 600, color: l.overdue ? "var(--st-overdue)" : l.dueToday ? "var(--st-followup)" : "var(--fg-2)", whiteSpace: "nowrap" }}>{l.nextFollowUpAt ? (l.overdue ? "Overdue " + rel(l.nextFollowUpAt) : rel(l.nextFollowUpAt)) : "—"}</span></td>
                  <td style={{ padding: "9px 12px", textAlign: "center", fontFamily: MONO, fontSize: 11.5, color: "var(--fg-2)" }}>{l.followUpCount}</td>
                  {canClear && onClearLead ? (
                    <td style={{ padding: "9px 6px", textAlign: "center" }}>
                      <button type="button" title="Clear lead" className="cd-closebtn" onClick={(e) => { e.stopPropagation(); onClearLead(l.id, l.name); }} style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--st-overdue)", cursor: "pointer" }}><i className="ph ph-trash" /></button>
                    </td>
                  ) : null}
                  <td onClick={() => onOpen(l.id)} className="cd-arrow" style={{ padding: "9px 12px", textAlign: "center", cursor: "pointer", color: "var(--fg-3)" }}><i className="ph ph-arrow-right" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {leads && slice.length === 0 && <div style={{ padding: 56, textAlign: "center", color: "var(--fg-3)" }}><i className="ph ph-magnifying-glass" style={{ fontSize: 34, opacity: 0.5 }} /><div style={{ fontWeight: 600, color: "var(--fg-2)", marginTop: 12 }}>No leads match your filters</div><div style={{ fontSize: 12, marginTop: 4 }}>Try clearing search or filters.</div></div>}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 16px", borderTop: "1px solid var(--border)" }}>
          <span style={{ fontSize: 11.5, color: "var(--fg-3)" }}>Showing {leads?.total ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, leads?.total || 0)} of {leads?.total || 0}</span>
          <div style={{ display: "flex", gap: 4 }}>
            <button onClick={() => setPage(Math.max(1, page - 1))} style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", cursor: "pointer" }}><i className="ph ph-caret-left" /></button>
            {pageNums.map((p, i) => (
              <Fragment key={p}>
                {i > 0 && pageNums[i] - pageNums[i - 1] > 1 ? <span style={{ color: "var(--fg-3)", padding: "0 4px" }}>…</span> : null}
                <button onClick={() => setPage(p)} style={{ minWidth: 30, height: 30, padding: "0 8px", border: `1px solid ${p === page ? "var(--primary)" : "var(--border)"}`, borderRadius: 8, background: p === page ? "var(--primary)" : "var(--surface)", color: p === page ? "var(--primary-fg)" : "var(--fg-2)", cursor: "pointer", fontFamily: MONO, fontSize: 12, fontWeight: p === page ? 600 : 400 }}>{p}</button>
              </Fragment>
            ))}
            <button onClick={() => setPage(Math.min(pages, page + 1))} style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--fg-2)", cursor: "pointer" }}><i className="ph ph-caret-right" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

function LeadDetailView({ lead, tab, setTab, onBack, onFollow, onAssign, onConvert, onClose, onAppt, onInterested, onReopen, onCall, onEmail, onSms, onWa, onEdit, onClear, canAssign, canConvert, canClose, canFollow, canAppt, canAudit, canEdit, canClear, canEditFu, onEditFu, onApptStatus }: {
  lead: LeadDetail; tab: string; setTab: (t: string) => void; onBack: () => void;
  onFollow: () => void; onAssign: () => void; onConvert: () => void; onClose: () => void; onAppt: () => void;
  onInterested: () => void; onReopen: () => void; onCall: () => void; onEmail: () => void; onSms: () => void; onWa: () => void;
  onEdit?: () => void; onClear?: () => void; canAssign?: boolean; canConvert?: boolean; canClose?: boolean; canFollow?: boolean; canAppt?: boolean; canAudit?: boolean; canEdit?: boolean;
  canClear?: boolean; canEditFu?: boolean; onEditFu?: (f: LeadDetail["followUps"][number]) => void;
  onApptStatus?: (id: string, status: string) => void;
}) {
  const facts = [
    ["Lead ID", lead.publicId], ["Email", lead.email || "—"], ["Phone", lead.phone || "—"], ["Category", lead.category?.name || "—"], ["Source", lead.source?.name || "—"],
    ["Website", lead.website?.name || "—"], ["Form", lead.form?.name || "—"], ["Submitted", fmtDate(lead.createdAt)], ["Priority", lead.priority],
    ["Next follow-up", lead.nextFollowUpAt ? fmtDateTime(lead.nextFollowUpAt) : "—"],
    ["Appointment", lead.appointment ? fmtDate(lead.appointment.scheduledAt) + " · " + lead.appointment.status : "—"],
    ["Conversion", lead.conversion ? money(lead.conversion.value) : "—"],
  ];
  const tl = lead.timeline;
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <button onClick={onBack} className="cd-ghost" style={{ border: "none", background: "none", color: "var(--fg-2)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, display: "flex", alignItems: "center", gap: 5, marginBottom: 12 }}><i className="ph ph-arrow-left" /> Back to leads</button>
      <div className="cd-detail-grid" style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 16, alignItems: "start" }}>
        <div>
          <div style={{ ...card, padding: 18 }}>
            {lead.overdue && <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", marginBottom: 14, borderRadius: 9, background: "color-mix(in oklab,var(--st-overdue) 12%,transparent)", color: "var(--st-overdue)", fontWeight: 600, fontSize: 12 }}><i className="ph-bold ph-warning-circle" />Follow-up overdue — was due {fmtDate(lead.nextFollowUpAt)}</div>}
            <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
              <span style={{ width: 52, height: 52, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 18, fontWeight: 600, flexShrink: 0, background: lead.assignee?.color || "var(--primary)" }}>{initials(lead.name)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-.01em" }}>{lead.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 20, color: lead.status.color, background: statusBg(lead.status.color), display: "inline-flex", alignItems: "center", gap: 5 }}><i className={lead.status.icon} />{lead.status.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 20, color: PR[lead.priority], background: statusBg(PR[lead.priority] || "var(--fg-3)") }}>{lead.priority}</span>
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 8, fontSize: 12, color: "var(--fg-2)" }}>
                  <span style={{ fontFamily: MONO }}><i className="ph ph-hash" style={{ color: "var(--fg-3)" }} /> {lead.publicId}</span>
                  <span><i className="ph ph-phone" style={{ color: "var(--fg-3)" }} /> {lead.phone}</span>
                  <span><i className="ph ph-envelope-simple" style={{ color: "var(--fg-3)" }} /> {lead.email}</span>
                  <span><i className="ph ph-globe" style={{ color: "var(--fg-3)" }} /> {lead.website?.name}</span>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
              <button onClick={onCall} className="cd-callbtn" style={actBtn}><i className="ph ph-phone" style={{ color: "var(--st-converted)" }} />Call</button>
              <button onClick={onEmail} className="cd-emailbtn" style={actBtn}><i className="ph ph-envelope-simple" style={{ color: "var(--st-new)" }} />Email</button>
              <button onClick={onSms} style={actBtn}><i className="ph ph-chat-circle" style={{ color: "var(--st-new)" }} />SMS</button>
              <button onClick={onWa} style={actBtn}><i className="ph ph-whatsapp-logo" style={{ color: "var(--st-converted)" }} />WhatsApp</button>
              <div style={{ flex: 1 }} />
              {canEdit && <button onClick={onEdit} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600 }}><i className="ph ph-pencil-simple" />Edit</button>}
              {canClear && onClear && <button onClick={onClear} className="cd-closebtn" style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--st-overdue)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600 }}><i className="ph ph-trash" />Clear Lead</button>}
              {canFollow && <button onClick={onFollow} className="cd-primary" style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 13px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600 }}><i className="ph-bold ph-plus" />Add Follow-Up</button>}
            </div>
          </div>
          <div style={{ display: "flex", gap: 2, margin: "16px 0 0", borderBottom: "1px solid var(--border)" }}>
            {[{ id: "timeline", l: "Timeline", n: lead.timeline.length }, { id: "followups", l: "Follow-Ups", n: lead.followUps.length }, ...(canAudit ? [{ id: "audit", l: "Audit", n: 0 }] : [])].map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{ padding: "9px 14px", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, color: tab === t.id ? "var(--fg)" : "var(--fg-3)", borderBottom: `2px solid ${tab === t.id ? "var(--primary)" : "transparent"}` }}>{t.l} {t.n ? <span style={{ fontFamily: MONO, color: "var(--fg-3)", fontWeight: 400 }}>{t.n}</span> : null}</button>
            ))}
          </div>
          {tab === "timeline" && (
            <div style={{ ...card, borderTop: "none", borderRadius: "0 0 12px 12px", padding: "20px 20px 8px" }}>
              {tl.map((e, i) => {
                const m = EMAP[e.type] || ["ph ph-circle", "var(--fg-2)"];
                return (
                  <div key={i} style={{ display: "flex", gap: 13, position: "relative", paddingBottom: 18 }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}><span style={{ width: 30, height: 30, borderRadius: 8, display: "grid", placeItems: "center", color: m[1], background: statusBg(m[1]), zIndex: 1 }}><i className={m[0]} style={{ fontSize: 15 }} /></span><div style={{ width: 2, flex: 1, background: "var(--border)", marginTop: 2, height: i === tl.length - 1 ? 0 : "auto" }} /></div>
                    <div style={{ flex: 1, minWidth: 0, paddingBottom: 4 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{e.title}</div>
                      {e.detail ? <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 2 }}>{e.detail}</div> : null}
                      <div style={{ fontSize: 10.5, color: "var(--fg-3)", marginTop: 3, fontFamily: MONO }}>{fmtDateTime(e.when)} · {e.actor}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {tab === "followups" && (
            <div style={{ ...card, borderTop: "none", borderRadius: "0 0 12px 12px", padding: 16 }}>
              {lead.followUps.length === 0 && <div style={{ padding: 32, textAlign: "center", color: "var(--fg-3)" }}><i className="ph ph-phone-slash" style={{ fontSize: 30, opacity: 0.5 }} /><div style={{ marginTop: 10, fontSize: 12.5 }}>No follow-ups recorded yet.</div></div>}
              {[...lead.followUps].reverse().map((f) => (
                <div key={f.seq} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 13, marginBottom: 10, background: "var(--surface-2)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}><span style={{ fontSize: 11, fontWeight: 700, fontFamily: MONO, padding: "2px 8px", borderRadius: 6, background: "var(--primary-soft)", color: "var(--primary)" }}>FU #{f.seq}</span><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600 }}><i className={f.methodIcon} style={{ color: "var(--fg-2)" }} />{f.method}</span><span style={{ marginLeft: "auto", fontSize: 11, color: "var(--fg-3)", fontFamily: MONO }}>{fmtDateTime(f.when)}</span>{canEditFu && f.id && onEditFu ? <button type="button" onClick={() => onEditFu(f)} style={{ ...chipBtn, padding: "3px 8px", fontSize: 11 }}>Edit</button> : null}</div>
                  <div style={{ fontSize: 12 }}><span style={{ color: "var(--fg-3)" }}>Result:</span> <span style={{ fontWeight: 600 }}>{f.result}</span></div>
                  {f.notes ? <div style={{ fontSize: 12, color: "var(--fg-2)", marginTop: 4 }}>{f.notes}</div> : null}
                  <div style={{ fontSize: 10.5, color: "var(--fg-3)", marginTop: 7, display: "flex", gap: 12 }}><span>By {f.staff}</span>{f.next ? <span>Next: {fmtDateTime(f.next)}</span> : null}</div>
                </div>
              ))}
            </div>
          )}
          {tab === "audit" && (
            <div style={{ ...card, borderTop: "none", borderRadius: "0 0 12px 12px", overflow: "hidden" }}>
              {lead.audit.map((a, i) => (
                <div key={i} style={{ display: "flex", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)", fontSize: 12 }}>
                  <i className="ph ph-shield-check" style={{ color: "var(--fg-3)", marginTop: 1 }} />
                  <div style={{ flex: 1 }}><div><span style={{ fontWeight: 600 }}>{a.event}</span> <span style={{ color: "var(--fg-2)" }}>{a.change}</span></div><div style={{ fontSize: 10.5, color: "var(--fg-3)", marginTop: 2, fontFamily: MONO }}>{fmtDateTime(a.when)} · {a.actor}</div></div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ ...card, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-3)", marginBottom: 12 }}>Lead details</div>
            {facts.map((d) => (
              <div key={d[0]} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: "1px solid var(--border)", gap: 10 }}><span style={{ fontSize: 12, color: "var(--fg-3)" }}>{d[0]}</span><span style={{ fontSize: 12, fontWeight: 600, textAlign: "right" }}>{d[1]}</span></div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0 2px" }}><span style={{ fontSize: 12, color: "var(--fg-3)" }}>Assigned to</span>{lead.assignee ? <div style={{ display: "flex", alignItems: "center", gap: 7 }}><span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 9, fontWeight: 600, background: lead.assignee.color }}>{initials(lead.assignee.name)}</span><span style={{ fontSize: 12, fontWeight: 600 }}>{lead.assignee.name}</span></div> : "—"}</div>
          </div>
          <div style={{ ...card, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: ".05em", textTransform: "uppercase", color: "var(--fg-3)", marginBottom: 11 }}>Actions</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {canAssign && <button onClick={onAssign} className="cd-sidebtn" style={sideBtn}><i className="ph ph-user-switch" style={{ color: "var(--fg-2)" }} />Assign / Reassign</button>}
              {canAppt && <button onClick={onAppt} className="cd-sidebtn" style={sideBtn}><i className="ph ph-calendar-plus" style={{ color: "var(--st-appt)" }} />Schedule Appointment</button>}
              {lead.allowedTransitions?.includes("interested") && <button onClick={onInterested} className="cd-sidebtn" style={sideBtn}><i className="ph ph-star" style={{ color: "var(--st-interested)" }} />Mark Interested</button>}
              {canConvert && <button onClick={onConvert} className="cd-convert" style={{ ...sideBtn, padding: "10px 12px", border: "none", background: "var(--st-converted)", color: "#fff", fontWeight: 600 }}><i className="ph-bold ph-check-circle" />Mark as Converted</button>}
              {canClose && <button onClick={onClose} className="cd-closebtn" style={{ ...sideBtn, color: "var(--st-overdue)" }}><i className="ph ph-x-circle" />Close Lead</button>}
              {canClear && onClear && <button onClick={onClear} className="cd-closebtn" style={{ ...sideBtn, color: "var(--st-overdue)" }}><i className="ph ph-trash" />Clear Lead</button>}
              {lead.canReopen && <button onClick={onReopen} style={sideBtn}><i className="ph ph-arrow-counter-clockwise" style={{ color: "var(--primary)" }} />Reopen Lead</button>}
            </div>
            {lead.appointments && lead.appointments.length > 0 && onApptStatus && (
              <div style={{ marginTop: 12 }}>
                {lead.appointments.slice(0, 3).map((a) => (
                  <div key={a.id} style={{ display: "flex", gap: 6, marginTop: 6, alignItems: "center" }}>
                    <span style={{ fontSize: 11, color: "var(--fg-3)", flex: 1 }}>{fmtDate(a.scheduledAt)} · {a.status}</span>
                    {["Confirmed","Completed","Cancelled","No Show"].map((st) => (
                      <button key={st} onClick={() => onApptStatus(a.id, st)} style={{ ...chipBtn, padding: "3px 7px", fontSize: 10 }}>{st}</button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const actBtn: React.CSSProperties = { display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 500 };
const sideBtn: React.CSSProperties = { display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", border: "1px solid var(--border)", borderRadius: 9, background: "var(--surface-2)", color: "var(--fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, textAlign: "left" };

function QueueView({ queue, onOpen, onFollow }: { queue: { overdue: LeadRow[]; today: LeadRow[]; upcoming: LeadRow[]; completed: LeadRow[] }; onOpen: (id: string) => void; onFollow: (id: string) => void }) {
  const buckets = [
    { title: "Due Today", icon: "ph-sun", color: "var(--st-followup)", items: queue.today, headBg: "color-mix(in oklab,var(--st-followup) 7%,transparent)" },
    { title: "Overdue", icon: "ph-warning-circle", color: "var(--st-overdue)", items: queue.overdue, headBg: "color-mix(in oklab,var(--st-overdue) 7%,transparent)" },
    { title: "Upcoming", icon: "ph-calendar", color: "var(--st-new)", items: queue.upcoming, headBg: "transparent" },
    { title: "Recently Completed", icon: "ph-check-circle", color: "var(--st-converted)", items: queue.completed, headBg: "transparent" },
  ];
  return (
    <div className="cd-queue-grid" style={{ animation: "fadeIn .3s", display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 16 }}>
      {buckets.map((q) => (
        <div key={q.title} style={{ ...card, overflow: "hidden" }}>
          <div style={{ padding: "13px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8, background: q.headBg }}><i className={"ph " + q.icon} style={{ color: q.color }} /><span style={{ fontWeight: 600, fontSize: 13.5 }}>{q.title}</span><span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 600, padding: "2px 9px", borderRadius: 20, color: q.color, background: statusBg(q.color), fontFamily: MONO }}>{q.items.length}</span></div>
          <div className="cd-scroll" style={{ maxHeight: 440, overflowY: "auto" }}>
            {q.items.length === 0 && <div style={{ padding: 30, textAlign: "center", color: "var(--fg-3)", fontSize: 12.5 }}><i className="ph ph-check-circle" style={{ fontSize: 26, opacity: 0.5 }} /><div style={{ marginTop: 8 }}>Nothing here.</div></div>}
            {q.items.map((i) => (
              <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
                <span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 10, fontWeight: 600, flexShrink: 0, background: i.assignee?.color || "var(--primary)" }}>{initials(i.name)}</span>
                <div onClick={() => onOpen(i.id)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>{i.name}<span style={{ width: 7, height: 7, borderRadius: 3, background: i.category?.color }} /></div>
                  <div style={{ fontSize: 11, color: "var(--fg-3)" }}>{i.category?.name} · {i.prevResult || "No contact yet"}</div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}><div style={{ fontSize: 11, fontWeight: 600, color: q.color }}>{i.nextFollowUpAt ? rel(i.nextFollowUpAt) : i.status.key === "converted" ? "Converted" : "—"}</div><div style={{ fontSize: 10, color: "var(--fg-3)" }}>{i.assignee?.name.split(" ")[0]}</div></div>
                <button onClick={() => onFollow(i.id)} title="Add follow-up" style={{ width: 30, height: 30, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--primary)", cursor: "pointer", flexShrink: 0 }}><i className="ph ph-plus" /></button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PerfView({ staff }: { staff: Dash["staff"] }) {
  const cols = ["Staff", "Assigned", "Contacted", "Follow-ups", "Appts", "Converted", "Pending", "Overdue", "Conv. rate"];
  return (
    <div style={{ animation: "fadeIn .3s", ...card, overflow: "hidden" }}>
      <div className="cd-scroll" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
          <thead><tr style={{ background: "var(--surface-2)" }}>{cols.map((c, i) => <th key={c} style={{ padding: "11px 14px", textAlign: i === 0 ? "left" : i === 8 ? "right" : "center", fontSize: 10.5, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--fg-3)", whiteSpace: "nowrap" }}>{c}</th>)}</tr></thead>
          <tbody>
            {staff.map((p) => (
              <tr key={p.id} className="cd-row" style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ padding: "12px 14px" }}><div style={{ display: "flex", alignItems: "center", gap: 10 }}><span style={{ width: 30, height: 30, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: p.color }}>{initials(p.name)}</span><div><div style={{ fontWeight: 600, fontSize: 12.5 }}>{p.name}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)" }}>{p.role}</div></div></div></td>
                {[p.assigned, p.contacted, p.followups, p.appointments].map((n, i) => <td key={i} style={{ padding: "12px 14px", textAlign: "center", fontFamily: MONO, fontSize: 12.5 }}>{n}</td>)}
                <td style={{ padding: "12px 14px", textAlign: "center", color: "var(--st-converted)", fontWeight: 600, fontFamily: MONO, fontSize: 12.5 }}>{p.converted}</td>
                <td style={{ padding: "12px 14px", textAlign: "center", fontFamily: MONO, fontSize: 12.5 }}>{p.pending}</td>
                <td style={{ padding: "12px 14px", textAlign: "center", color: p.overdue ? "var(--st-overdue)" : "var(--fg-2)", fontFamily: MONO, fontSize: 12.5 }}>{p.overdue}</td>
                <td style={{ padding: "12px 14px" }}><div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "flex-end" }}><div style={{ width: 56, height: 6, borderRadius: 4, background: "var(--surface-3)", overflow: "hidden" }}><div style={{ height: "100%", background: "var(--st-converted)", width: `${p.cr}%` }} /></div><span style={{ fontFamily: MONO, fontWeight: 600, fontSize: 12.5, width: 34, textAlign: "right" }}>{p.cr}%</span></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReportsView({ dash }: { dash: Dash }) {
  const kpis = [
    ["Conversion rate", dash.rates.conversion + "%", `${dash.counts.converted} of ${dash.counts.total} leads`],
    ["Contact rate", dash.rates.contact + "%", "reached at least once"],
    ["Appointment rate", dash.rates.appointment + "%", "booked a slot"],
    ["Avg revenue", money(dash.rates.avgRevenue), "per conversion"],
  ];
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        {kpis.map((k) => (
          <div key={k[0]} style={{ ...card, padding: 16 }}><div style={{ fontSize: 12, color: "var(--fg-2)" }}>{k[0]}</div><div style={{ fontSize: 26, fontWeight: 700, marginTop: 6, fontFamily: MONO }}>{k[1]}</div><div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 2 }}>{k[2]}</div></div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={{ ...card, padding: 18 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 14 }}>Source report</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={thL}>Source</th><th style={thR}>Leads</th><th style={thR}>Appts</th><th style={thR}>Conv</th><th style={thR}>Rate</th></tr></thead>
            <tbody>{dash.sourceReport.map((s) => <tr key={s.name} style={{ borderTop: "1px solid var(--border)" }}><td style={{ padding: "9px 0", fontSize: 12.5 }}>{s.name}</td><td style={tdR}>{s.leads}</td><td style={tdR}>{s.appts}</td><td style={{ ...tdR, color: "var(--st-converted)" }}>{s.conv}</td><td style={{ ...tdR, fontWeight: 600 }}>{s.rate}%</td></tr>)}</tbody>
          </table>
        </div>
        <div style={{ ...card, padding: 18 }}>
          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 14 }}>Category report</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={thL}>Category</th><th style={thR}>Leads</th><th style={thR}>Appts</th><th style={thR}>Conv</th><th style={thR}>Rate</th></tr></thead>
            <tbody>{dash.categoryReport.map((c) => <tr key={c.name} style={{ borderTop: "1px solid var(--border)" }}><td style={{ padding: "9px 0", fontSize: 12.5 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 3, background: c.color }} />{c.name}</span></td><td style={tdR}>{c.leads}</td><td style={tdR}>{c.appts}</td><td style={{ ...tdR, color: "var(--st-converted)" }}>{c.conv}</td><td style={{ ...tdR, fontWeight: 600 }}>{c.rate}%</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
const thL: React.CSSProperties = { textAlign: "left", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)", paddingBottom: 8 };
const thR: React.CSSProperties = { textAlign: "right", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)" };
const tdR: React.CSSProperties = { textAlign: "right", fontFamily: "var(--font-plex-mono), 'IBM Plex Mono', monospace", fontSize: 12 };

function WebsitesView({ onToast }: { onToast: (msg: string, icon?: string, color?: string) => void }) {
  type Site = {
    id: string;
    name: string;
    domain: string;
    status: string;
    apiKeyPrefix: string;
    sourceId?: string | null;
    forms: { id: string; name: string; status: string }[];
    leadCount: number;
  };
  const [ingestUrl, setIngestUrl] = useState("");
  const [sites, setSites] = useState<Site[]>([]);
  const [sources, setSources] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [formName, setFormName] = useState("Contact form");
  const [sourceId, setSourceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [extraForm, setExtraForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await api<{ ingestUrl: string; websites: Site[]; sources?: { id: string; name: string }[] }>("/api/websites");
    setIngestUrl(r.ingestUrl);
    setSites(r.websites);
    setSources(r.sources || []);
  }, []);

  useEffect(() => { load().catch(() => {}); }, [load]);

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied`);
    } catch {
      onToast("Copy failed — select the text instead", "ph ph-warning", "var(--st-overdue)");
    }
  }

  async function addSite() {
    setBusy(true);
    try {
      const r = await api<Site & { apiKey: string }>("/api/websites", {
        method: "POST",
        body: JSON.stringify({ name, domain, formName, sourceId: sourceId || undefined }),
      });
      setRevealed((m) => ({ ...m, [r.id]: r.apiKey }));
      setName("");
      setDomain("");
      setFormName("Contact form");
      await load();
      onToast("Website added — copy the key now. It will not be shown again.");
    } catch (e) {
      onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ animation: "fadeIn .3s", width: "100%" }}>
      <div style={{ ...card, padding: 16, marginBottom: 16 }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6 }}>Where should leads come from?</div>
        <p style={{ fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.55, margin: "0 0 14px" }}>
          Add each website that should send form submissions into this workspace. After you save, copy the connection details and send them to the person who built the form. You do not need to write any code.
        </p>
        <p style={{ fontSize: 12.5, color: "var(--fg-2)", lineHeight: 1.55, margin: "0 0 14px" }}>
          WordPress: <a href="/cadence-leads.zip" download style={{ color: "var(--primary)", fontWeight: 600 }}>download the Cadence plugin</a>, install it, then paste the URL and secret key under Settings → Cadence Leads. After that, any public form on the site is captured. Custom website: send a POST with name, email, phone, and message. The key — not an organization id — is what connects the form to this workspace.
        </p>
        <label style={lbl}>What do you call this website?</label>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Avonix website" style={inp} />
        <div style={{ marginTop: 12 }}>
          <label style={lbl}>Website address</label>
          <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="avonixai.com" style={inp} />
          <div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 4 }}>Leave blank if leads may come from more than one domain.</div>
        </div>
        <div style={{ marginTop: 12 }}>
          <label style={lbl}>Which form on that site?</label>
          <input value={formName} onChange={(e) => setFormName(e.target.value)} placeholder="Contact form" style={inp} />
          <div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 4 }}>Use the same name the website will send, so the right form is recognized.</div>
        </div>
        <div style={{ marginTop: 12 }}>
          <label style={lbl}>Stamp new leads with this source</label>
          <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} style={{ ...inp, cursor: "pointer" }}>
            <option value="">Choose a lead source</option>
            {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 4 }}>Create sources in Setup Center → Lead Sources if the list is empty. The form can still send a source name to override this.</div>
        </div>
        <button disabled={busy || !name.trim()} onClick={() => void addSite()} className="cd-primary" style={{ marginTop: 14, padding: "8px 13px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600 }}>Save website</button>
      </div>

      {sites.length === 0 ? (
        <div style={{ ...card, padding: 20, color: "var(--fg-3)", fontSize: 13 }}>No websites yet. Add one above to start receiving leads.</div>
      ) : sites.map((s) => (
        <div key={s.id} style={{ ...card, padding: 16, marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <i className="ph ph-globe" style={{ color: "var(--primary)" }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>{s.name}</div>
              <div style={{ fontSize: 11, color: "var(--fg-3)" }}>{s.domain === "*" ? "Any website" : s.domain} · {s.leadCount} leads</div>
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: s.status === "active" ? "var(--st-converted)" : "var(--fg-3)" }}>{s.status === "active" ? "Receiving leads" : "Paused"}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 12, color: "var(--fg-2)" }}>Source</span>
            <select value={s.sourceId || ""} onChange={async (e) => {
              try {
                await api(`/api/websites/${s.id}`, { method: "PATCH", body: JSON.stringify({ sourceId: e.target.value || null }) });
                await load();
                onToast("Source updated");
              } catch (err) {
                onToast((err as Error).message, "ph ph-warning", "var(--st-overdue)");
              }
            }} style={{ padding: "6px 8px", border: "1px solid var(--border)", borderRadius: 7, background: "var(--surface-2)", color: "var(--fg)", fontFamily: "inherit", fontSize: 12, cursor: "pointer" }}>
              <option value="">Not set</option>
              {sources.map((src) => <option key={src.id} value={src.id}>{src.name}</option>)}
            </select>
          </div>
          <div style={{ fontSize: 12, color: "var(--fg-2)", marginBottom: 8 }}>Forms: {s.forms.map((f) => f.name).join(", ") || "—"}</div>
          <label style={lbl}>Send this address to your website person</label>
          <div style={{ display: "flex", gap: 8, marginTop: 5 }}>
            <input readOnly value={ingestUrl} style={{ ...inp, marginTop: 0 }} />
            <button type="button" onClick={() => void copy(ingestUrl, "Address")} style={{ ...chipBtn, flexShrink: 0 }}>Copy</button>
          </div>
          <label style={{ ...lbl, display: "block", marginTop: 12 }}>Secret key</label>
          {revealed[s.id] ? (
            <div style={{ display: "flex", gap: 8, marginTop: 5 }}>
              <input readOnly value={revealed[s.id]} style={{ ...inp, marginTop: 0, fontFamily: MONO, fontSize: 11 }} />
              <button type="button" onClick={() => void copy(revealed[s.id], "Key")} style={{ ...chipBtn, flexShrink: 0 }}>Copy</button>
            </div>
          ) : (
            <div style={{ fontSize: 11.5, color: "var(--fg-3)", marginTop: 4 }}>Key starts with {s.apiKeyPrefix}… The full key is shown only when you create it or make a new one.</div>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
            <button type="button" onClick={async () => {
              const r = await api<Site & { apiKey: string }>(`/api/websites/${s.id}`, { method: "PATCH", body: JSON.stringify({ rotateKey: true }) });
              setRevealed((m) => ({ ...m, [s.id]: r.apiKey }));
              await load();
              onToast("New key created — update the website form");
            }} style={chipBtn}>Make a new key</button>
            <button type="button" onClick={async () => {
              await api(`/api/websites/${s.id}`, { method: "PATCH", body: JSON.stringify({ status: s.status === "active" ? "paused" : "active" }) });
              await load();
            }} style={chipBtn}>{s.status === "active" ? "Pause this site" : "Start receiving again"}</button>
            <button type="button" onClick={async () => {
              try {
                await api("/api/setup-center", { method: "POST", body: JSON.stringify({ action: "test-lead" }) });
                onToast("Test lead created — open Leads to see it");
              } catch (e) {
                onToast((e as Error).message, "ph ph-warning", "var(--st-overdue)");
              }
            }} style={chipBtn}>Send test lead</button>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <input value={extraForm[s.id] || ""} onChange={(e) => setExtraForm((m) => ({ ...m, [s.id]: e.target.value }))} placeholder="Another form name" style={{ ...inp, marginTop: 0 }} />
            <button type="button" onClick={async () => {
              const n = (extraForm[s.id] || "").trim();
              if (!n) return;
              await api(`/api/websites/${s.id}/forms`, { method: "POST", body: JSON.stringify({ name: n }) });
              setExtraForm((m) => ({ ...m, [s.id]: "" }));
              await load();
              onToast("Form added");
            }} style={chipBtn}>Add form</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function ConfigView({ boot, onToggle, onAdd, onSaveOrg }: {
  boot: Bootstrap;
  onToggle: (id: string, active: boolean, kind?: "category" | "source" | "status" | "method") => void;
  onAdd: () => void;
  onSaveOrg: (data: { maxFollowUps?: number; followUpClosePolicy?: string; timezone?: string }) => void;
}) {
  const [maxFu, setMaxFu] = useState(String(boot.org.maxFollowUps));
  const [policy, setPolicy] = useState(boot.org.followUpClosePolicy || "confirm");
  const [tz, setTz] = useState(boot.org.timezone || "America/New_York");
  return (
    <div style={{ animation: "fadeIn .3s", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}><span style={{ fontWeight: 600, fontSize: 13.5 }}>Lead Categories</span><button type="button" onClick={onAdd} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>+ Add</button></div>
        {boot.categories.map((c) => (
          <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
            <i className="ph ph-dots-six-vertical" style={{ color: "var(--fg-3)", cursor: "grab" }} />
            <span style={{ width: 12, height: 12, borderRadius: 4, background: c.color }} />
            <div style={{ flex: 1 }}><div style={{ fontSize: 12.5, fontWeight: 500 }}>{c.name}</div><div style={{ fontSize: 10.5, color: "var(--fg-3)" }}>{c.websiteName} · {c.count || 0} leads</div></div>
            <button type="button" onClick={() => onToggle(c.id, !c.active, "category")} style={{ width: 38, height: 22, borderRadius: 20, border: "none", cursor: "pointer", position: "relative", background: c.active ? "var(--primary)" : "var(--border-2)", transition: ".15s" }}><span style={{ position: "absolute", top: 2, left: c.active ? 18 : 2, width: 18, height: 18, borderRadius: "50%", background: "#fff", transition: ".15s" }} /></button>
          </div>
        ))}
      </div>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}><span style={{ fontWeight: 600, fontSize: 13.5 }}>Lead Statuses</span><button onClick={onAdd} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>+ Add</button></div>
        {boot.statuses.map((s) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
            <i className="ph ph-dots-six-vertical" style={{ color: "var(--fg-3)", cursor: "grab" }} />
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 20, color: s.color, background: statusBg(s.color) }}><i className={s.icon} style={{ fontSize: 11 }} />{s.name}</span>
            <div style={{ flex: 1, fontSize: 10.5, color: "var(--fg-3)", textAlign: "right" }}>{s.isTerminal ? "Terminal" : "Active · follow-up allowed"}</div>
          </div>
        ))}
      </div>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}><span style={{ fontWeight: 600, fontSize: 13.5 }}>Sources</span><button onClick={onAdd} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>+ Add</button></div>
        {boot.sources.map((s) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
            <div style={{ flex: 1, fontSize: 12.5, fontWeight: 500 }}>{s.name}</div>
          </div>
        ))}
      </div>
      <div style={{ ...card, padding: 16 }}>
        <form onSubmit={(e) => { e.preventDefault(); onSaveOrg({ timezone: tz, maxFollowUps: Number(maxFu), followUpClosePolicy: policy }); }}>
        <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 12 }}>Follow-up rules</div>
        <label style={lbl}>Organization timezone</label>
        <input value={tz} onChange={(e) => setTz(e.target.value)} style={inp} />
        <div style={{ marginTop: 12 }}><label style={lbl}>Maximum follow-ups</label><input type="number" min={1} max={20} value={maxFu} onChange={(e) => setMaxFu(e.target.value)} style={inp} /></div>
        <div style={{ marginTop: 12 }}><label style={lbl}>After maximum</label>
          <select value={policy} onChange={(e) => setPolicy(e.target.value)} style={inp}>
            <option value="auto">Close automatically</option>
            <option value="confirm">Require staff confirmation</option>
            <option value="manager">Require manager confirmation</option>
          </select>
        </div>
        <button type="submit" className="cd-primary" style={{ marginTop: 14, padding: "8px 13px", border: "none", borderRadius: 8, background: "var(--primary)", color: "var(--primary-fg)", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600 }}>Save rules</button>
        <div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 10 }}>Contact methods: {boot.contactMethods.map((m) => m.name).join(" · ")}</div>
        </form>
      </div>
    </div>
  );
}

function RolesView({ boot, roles, onInvite, onToggleStaff, onPerm, onToast }: {
  boot: Bootstrap;
  roles: { roles: { id: string; name: string; key: string }[]; matrix: { group: string; perms: { key: string; cells: boolean[] }[] }[] } | null;
  onInvite: () => void;
  onToggleStaff: (id: string, action: "activate" | "deactivate") => void;
  onPerm: (roleId: string, permissionKey: string, enabled: boolean) => void;
  onToast?: (msg: string, icon?: string, color?: string) => void;
}) {
  const cols = roles?.roles.map((r) => r.name) || ROLE_COLS;
  return (
    <div style={{ animation: "fadeIn .3s" }}>
      <div style={{ ...card, overflow: "hidden", marginBottom: 16 }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center" }}><span style={{ fontWeight: 600, fontSize: 13.5 }}>Staff members</span><button onClick={onInvite} style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--primary)", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontWeight: 600 }}>+ Invite</button></div>
        {boot.staff.map((s) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
            <span style={{ width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center", color: "#fff", fontSize: 11, fontWeight: 600, background: s.color }}>{initials(s.name)}</span>
            <div style={{ flex: 1 }}><div style={{ fontSize: 12.5, fontWeight: 600 }}>{s.name}</div><div style={{ fontSize: 11, color: "var(--fg-3)" }}>{s.email}</div></div>
            <span style={{ fontSize: 11, fontWeight: 600, padding: "3px 10px", borderRadius: 20, background: "var(--surface-3)", color: "var(--fg-2)" }}>{s.role}</span>
            <span style={{ fontSize: 11, color: "var(--fg-3)", width: 80, textAlign: "right", fontFamily: MONO }}>{s.leads} leads</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: s.status === "active" ? "var(--st-converted)" : "var(--fg-3)" }}><span style={{ width: 7, height: 7, borderRadius: "50%", background: s.status === "active" ? "var(--st-converted)" : "var(--fg-3)" }} />{s.status === "active" ? "Active" : s.status}</span>
            {s.roleKey !== "owner" && s.status !== "active" && <button onClick={() => void api("/api/staff", { method: "PATCH", body: JSON.stringify({ staffId: s.id, action: "resend" }) }).then(() => onToast?.("Invite sent")).catch((e: Error) => onToast?.(e.message, "ph ph-warning", "var(--st-overdue)"))} style={{ ...chipBtn, fontSize: 11 }}>Resend invite</button>}
            {s.roleKey !== "owner" && <button onClick={() => onToggleStaff(s.id, s.status === "active" ? "deactivate" : "activate")} style={{ ...chipBtn, fontSize: 11 }}>{s.status === "active" ? "Deactivate" : "Activate"}</button>}
          </div>
        ))}
      </div>
      <div style={{ ...card, overflow: "hidden" }}>
        <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", fontWeight: 600, fontSize: 13.5 }}>Permission matrix</div>
        <div className="cd-scroll" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 640 }}>
            <thead><tr style={{ background: "var(--surface-2)" }}><th style={{ textAlign: "left", padding: "10px 16px", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)" }}>Permission</th>{cols.map((r) => <th key={r} style={{ padding: "10px 12px", fontSize: 10.5, textTransform: "uppercase", color: "var(--fg-3)", textAlign: "center" }}>{r}</th>)}</tr></thead>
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
                            <button disabled={locked} onClick={() => role && onPerm(role.id, p.key, !c)} style={{ border: "none", background: "none", cursor: locked ? "default" : "pointer" }}>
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
    </div>
  );
}

function AuditView({ items, onClear }: { items: { actor: string; action: string; target: string | null; change: string | null; when: string }[]; onClear: () => void }) {
  const iconFor = (action: string) => {
    if (action.includes("convert")) return ["ph ph-check-circle", "var(--st-converted)"] as const;
    if (action.includes("close")) return ["ph ph-x-circle", "var(--st-closed)"] as const;
    if (action.includes("assign")) return ["ph ph-user-switch", "var(--primary)"] as const;
    if (action.includes("creat")) return ["ph ph-user-plus", "var(--st-new)"] as const;
    if (action.includes("status") || action.includes("follow")) return ["ph ph-tag", "var(--st-interested)"] as const;
    return ["ph ph-shield-check", "var(--primary)"] as const;
  };
  return (
    <div style={{ animation: "fadeIn .3s", ...card, overflow: "hidden" }}>
      <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)", display: "flex", alignItems: "center", gap: 8 }}>
        <i className="ph ph-shield-check" style={{ color: "var(--fg-2)" }} />
        <span style={{ fontWeight: 600, fontSize: 13.5 }}>Activity & audit log</span>
        <button type="button" onClick={onClear} disabled={items.length === 0} className="cd-closebtn" style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, padding: "6px 12px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface-2)", color: "var(--st-overdue)", cursor: items.length === 0 ? "default" : "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 600, opacity: items.length === 0 ? 0.45 : 1 }}>
          <i className="ph ph-trash" />Clear
        </button>
      </div>
      <div className="cd-scroll" style={{ maxHeight: 600, overflowY: "auto" }}>
        {items.length === 0 && <div style={{ padding: 40, textAlign: "center", color: "var(--fg-3)", fontSize: 12.5 }}>No activity yet.</div>}
        {items.map((a, i) => {
          const [icon, color] = iconFor(a.action);
          return (
            <div key={i} style={{ display: "flex", gap: 12, padding: "11px 16px", borderBottom: "1px solid var(--border)" }}>
              <span style={{ width: 28, height: 28, borderRadius: 7, display: "grid", placeItems: "center", flexShrink: 0, color, background: statusBg(color) }}><i className={icon} style={{ fontSize: 14 }} /></span>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 12.5 }}><span style={{ fontWeight: 600 }}>{a.actor}</span> {a.action.replace(/\./g, " ")} {a.target ? <span style={{ fontWeight: 600 }}>{a.target}</span> : null}</div>{a.change ? <div style={{ fontSize: 11, color: "var(--fg-3)", marginTop: 2 }}>{a.change}</div> : null}</div>
              <span style={{ fontSize: 10.5, color: "var(--fg-3)", whiteSpace: "nowrap", fontFamily: MONO }}>{fmtDateTime(a.when)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

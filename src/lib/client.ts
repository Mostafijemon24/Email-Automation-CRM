export type ApiError = Error & { status?: number; data?: Record<string, unknown> };

export async function api<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts?.headers || {}),
    },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const err = new Error(data.error || "Request failed") as ApiError;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function downloadFile(path: string, filename: string) {
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) {
    const text = await res.text();
    let msg = "Download failed";
    try {
      const data = JSON.parse(text) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      /* not JSON */
    }
    const err = new Error(msg) as ApiError;
    err.status = res.status;
    throw err;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function statusBg(color: string) {
  return `color-mix(in oklab,${color} 14%,transparent)`;
}

export function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function fmtDateTime(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return (
    d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) +
    " · " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  );
}

export function rel(iso?: string | null, now = new Date()) {
  if (!iso) return "—";
  const d = new Date(iso);
  const day = 86400000;
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dd = Math.round((a.getTime() - b.getTime()) / day);
  if (dd < 0) {
    const n = Math.abs(dd);
    return n === 1 ? "tomorrow" : "in " + n + "d";
  }
  if (dd === 0) return "today";
  if (dd === 1) return "yesterday";
  if (dd < 30) return dd + "d ago";
  return fmtDate(iso);
}

export function money(n: number) {
  return "$" + Number(n).toLocaleString("en-US");
}

export const EMAP: Record<string, [string, string]> = {
  created: ["ph ph-sparkle", "var(--st-new)"],
  assigned: ["ph ph-user-switch", "var(--primary)"],
  followup: ["ph ph-phone", "var(--st-followup)"],
  appointment: ["ph ph-calendar-check", "var(--st-appt)"],
  converted: ["ph ph-check-circle", "var(--st-converted)"],
  closed: ["ph ph-x-circle", "var(--st-closed)"],
  status: ["ph ph-tag", "var(--st-interested)"],
};

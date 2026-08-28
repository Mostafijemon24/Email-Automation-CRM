export function isDemoMode() {
  return process.env.DEMO_MODE === "true";
}

export function isProduction() {
  return process.env.NODE_ENV === "production";
}

export function appUrl() {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function overdueCronSecret() {
  return process.env.CRON_SECRET || "";
}

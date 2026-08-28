import { isProduction } from "./config";

type LogCtx = {
  path?: string;
  method?: string;
  userId?: string;
  organizationId?: string;
  code?: string;
};

function safeMessage(err: unknown) {
  if (err instanceof Error) return err.message.slice(0, 500);
  return "unknown_error";
}

export function logError(err: unknown, ctx: LogCtx = {}) {
  const payload = {
    level: "error",
    msg: safeMessage(err),
    path: ctx.path,
    method: ctx.method,
    userId: ctx.userId,
    organizationId: ctx.organizationId,
    code: ctx.code,
    at: new Date().toISOString(),
  };
  console.error(JSON.stringify(payload));
}

export function logInfo(msg: string, extra?: Record<string, unknown>) {
  if (isProduction()) {
    const { token: _t, password: _p, url: _u, ...rest } = (extra || {}) as Record<string, unknown>;
    void _t;
    void _p;
    void _u;
    console.info(JSON.stringify({ level: "info", msg, ...rest, at: new Date().toISOString() }));
    return;
  }
  console.info(JSON.stringify({ level: "info", msg, ...extra, at: new Date().toISOString() }));
}

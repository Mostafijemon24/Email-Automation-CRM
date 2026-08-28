import { NextResponse } from "next/server";
import { AppError } from "./errors";
import { ZodError } from "zod";
import { logError } from "./log";
import { isProduction } from "./config";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleError(err: unknown) {
  if (err instanceof AppError) {
    if (err.status >= 500) logError(err, { code: err.code });
    return NextResponse.json(
      { error: err.message, code: err.code, ...(err.extra || {}) },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Invalid request", code: "validation_error", issues: isProduction() ? undefined : err.issues },
      { status: 400 },
    );
  }
  logError(err, { code: "server_error" });
  return NextResponse.json({ error: "Internal server error", code: "server_error" }, { status: 500 });
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

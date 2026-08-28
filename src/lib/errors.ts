export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const errors = {
  unauthorized: (msg = "Authentication required") => new AppError(401, msg, "unauthorized"),
  forbidden: (msg = "You do not have permission to perform this action", extra?: Record<string, unknown>) =>
    new AppError(403, msg, "forbidden", extra),
  notFound: (msg = "Not found") => new AppError(404, msg, "not_found"),
  conflict: (msg: string, extra?: Record<string, unknown>) =>
    new AppError(409, msg, "conflict", extra),
  duplicate: (msg: string, extra?: Record<string, unknown>) =>
    new AppError(409, msg, "duplicate", extra),
  validation: (msg: string, extra?: Record<string, unknown>) =>
    new AppError(400, msg, "validation_error", extra),
  rateLimited: (msg = "Too many requests") => new AppError(429, msg, "rate_limited"),
  server: (msg = "Internal server error") => new AppError(500, msg, "server_error"),
};

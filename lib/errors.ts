export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  badRequest: (message = "Invalid request", details?: unknown) =>
    new ApiError(400, "BAD_REQUEST", message, details),
  unauthorized: (message = "Authentication required") => new ApiError(401, "UNAUTHORIZED", message),
  forbidden: (message = "You do not have permission to do that") =>
    new ApiError(403, "FORBIDDEN", message),
  notFound: (message = "Not found") => new ApiError(404, "NOT_FOUND", message),
  linkNotFound: () =>
    new ApiError(404, "LINK_NOT_FOUND", "This link has expired or doesn't exist."),
  gone: (message = "This link is no longer available") => new ApiError(410, "GONE", message),
  conflict: (message = "Conflict") => new ApiError(409, "CONFLICT", message),
  tooLarge: (message = "File is too large") => new ApiError(413, "TOO_LARGE", message),
  rateLimited: (message = "Too many attempts. Try again later.") =>
    new ApiError(429, "RATE_LIMITED", message),
  internal: (message = "Something went wrong") => new ApiError(500, "INTERNAL", message),
  storage: (message = "Storage operation failed") => new ApiError(502, "STORAGE_ERROR", message),
};

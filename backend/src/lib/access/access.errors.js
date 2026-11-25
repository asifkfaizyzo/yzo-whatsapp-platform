// backend/src/lib/access/access.errors.js (do not remove this comment)

import { ACCESS_HTTP_STATUS } from "./access.constants.js";

export class AuthError extends Error {
  constructor(message, statusCode = 400, code = null, details = null) {
    super(message);
    this.name = "AuthError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  // Build from a known access code; status comes from the shared map.
  static fromCode(code, message, details = null) {
    return new AuthError(message, ACCESS_HTTP_STATUS[code] ?? 400, code, details);
  }
}

// Duck-typed so the old per-file AuthError classes still match during the migration.
export const isAuthError = (err) =>
  err instanceof AuthError || err?.name === "AuthError";
// backend/src/lib/access/access.constants.js (do not remove this comment)

// Single source of truth for state vocabulary. Plain strings, no Prisma import,
// so pure functions (evaluateAccess) and tests can use them without a DB client.

export const ONBOARDING = Object.freeze({
  PENDING: "PENDING",
  ONBOARDING: "ONBOARDING",
  COMPLETED: "COMPLETED",
});

export const ACCOUNT = Object.freeze({
  ACTIVE: "ACTIVE",
  BLOCKED: "BLOCKED",
  DELETED: "DELETED",
});

// Stored values only. GRACE_PERIOD is derived and never written.
export const SUBSCRIPTION = Object.freeze({
  NONE: "NONE",
  TRIALING: "TRIALING",
  ACTIVE: "ACTIVE",
  BLOCKED: "BLOCKED",
  EXPIRED: "EXPIRED",
});
export const SUBSCRIPTION_GRACE = "GRACE_PERIOD"; // derived display value

export const AUTOPAY = Object.freeze({
  PENDING: "PENDING",
  ENABLED: "ENABLED",
  PAUSED: "PAUSED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
  NOT_APPLICABLE: "NOT_APPLICABLE",
});

export const PAYMENT_STATUS = Object.freeze({
  CREATED: "CREATED",
  PENDING: "PENDING",
  AUTHORIZED: "AUTHORIZED",
  CAPTURED: "CAPTURED",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
  PARTIALLY_REFUNDED: "PARTIALLY_REFUNDED",
  CANCELLED: "CANCELLED",
});

export const ADDON_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  EXPIRED: "EXPIRED",
  REVOKED: "REVOKED",
});

export const PLAN_STATUS = Object.freeze({
  ACTIVE: "ACTIVE",
  INACTIVE: "INACTIVE",
  ARCHIVED: "ARCHIVED",
});

export const PLAN_SOURCE = Object.freeze({
  TRIAL: "TRIAL",
  PURCHASE: "PURCHASE",
  ADMIN_ASSIGNED: "ADMIN_ASSIGNED",
});

export const CREATED_VIA = Object.freeze({ SELF: "SELF", ADMIN: "ADMIN" });

// The state axes that have a transition table (see transitions.js).
export const AXIS = Object.freeze({
  ONBOARDING: "onboarding",
  ACCOUNT: "account",
  SUBSCRIPTION: "subscription",
  AUTOPAY: "autopay",
  PAYMENT: "payment",
  ADDON: "addon",
});

// Error / response codes sent to clients.
export const ACCESS_CODES = Object.freeze({
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  ACCOUNT_BLOCKED: "ACCOUNT_BLOCKED",
  ACCOUNT_NOT_OPERATIONAL: "ACCOUNT_NOT_OPERATIONAL",
  PASSWORD_CHANGE_REQUIRED: "PASSWORD_CHANGE_REQUIRED",
  SESSION_REPLACED: "SESSION_REPLACED",
  SETUP_REQUIRED: "SETUP_REQUIRED",
  PLAN_REQUIRED: "PLAN_REQUIRED",
  PLAN_NOT_PURCHASABLE: "PLAN_NOT_PURCHASABLE",
  SUBSCRIPTION_BLOCKED: "SUBSCRIPTION_BLOCKED",
  ILLEGAL_TRANSITION: "ILLEGAL_TRANSITION",
  USER_DEACTIVATED: "USER_DEACTIVATED",
  INVALID_ARGUMENT: "INVALID_ARGUMENT",
  NOT_FOUND: "NOT_FOUND",
});

export const ACCESS_HTTP_STATUS = Object.freeze({
  INVALID_CREDENTIALS: 401,
  ACCOUNT_BLOCKED: 403,
  ACCOUNT_NOT_OPERATIONAL: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  SESSION_REPLACED: 401,
  SETUP_REQUIRED: 403,
  PLAN_REQUIRED: 403,
  PLAN_NOT_PURCHASABLE: 409,
  SUBSCRIPTION_BLOCKED: 403,
  ILLEGAL_TRANSITION: 409,
  USER_DEACTIVATED: 403,
  INVALID_ARGUMENT: 422,
  NOT_FOUND: 404,
});

// Route classes declared per route (design section 4).
export const ROUTE_CLASS = Object.freeze({
  PUBLIC: "PUBLIC",                   // no auth
  AUTH_ONLY: "AUTH_ONLY",             // logged in; /me, logout, refresh, change-password
  SETUP: "SETUP",                     // signup completion + profile wizard
  BILLING_ALLOWED: "BILLING_ALLOWED", // plan selection, pay, invoices (owner only)
  FULL_APP: "FULL_APP",               // everything else
});

// Actor used for automated work (crons, workers, webhooks).
export const SYSTEM_ACTOR = Object.freeze({
  id: "SYSTEM",
  type: "SYSTEM", // SenderType.SYSTEM
  name: "Automated System",
  email: "system@platform.internal",
});
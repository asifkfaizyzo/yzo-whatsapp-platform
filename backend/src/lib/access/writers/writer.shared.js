// backend/src/lib/access/writers/writer.shared.js (do not remove this comment)

import prisma from "../../../config/prisma.js";
import { AuthError } from "../access.errors.js";
import { ACCESS_CODES } from "../access.constants.js";

export const DAY_MS = 86_400_000;
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY_MS);

// Callers open the transaction; writers only run inside one.
export const runInTx = (fn, opts = {}) =>
  prisma.$transaction(fn, { maxWait: 5000, timeout: 15000, ...opts });

// An interactive tx client has $queryRaw but no $transaction.
export function assertInTx(tx) {
  if (!tx || typeof tx.$queryRaw !== "function" || typeof tx.$transaction === "function") {
    throw new Error("State writers must run inside prisma.$transaction (pass the tx client).");
  }
}

// Row locks (SELECT ... FOR UPDATE), same convention as loadLocked.
export const lockTenant = (tx, tenantId) =>
  tx.$queryRaw`SELECT id FROM "tenants" WHERE id = ${tenantId} FOR UPDATE`;
export const lockSubscription = (tx, tenantId) =>
  tx.$queryRaw`SELECT "tenantId" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`;
export const lockPayment = (tx, paymentId) =>
  tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId} FOR UPDATE`;
export const lockAddOn = (tx, tenantAddOnId) =>
  tx.$queryRaw`SELECT id FROM "tenant_add_ons" WHERE id = ${tenantAddOnId} FOR UPDATE`;

export const notFound = (what) =>
  AuthError.fromCode(ACCESS_CODES.NOT_FOUND, `${what} not found`);
export const invalidArg = (message, details = null) =>
  AuthError.fromCode(ACCESS_CODES.INVALID_ARGUMENT, message, details);
export const illegalState = (message, details = null) =>
  AuthError.fromCode(ACCESS_CODES.ILLEGAL_TRANSITION, message, details);

export function requireReason(reason, label = "A reason") {
  const r = typeof reason === "string" ? reason.trim() : "";
  if (r.length < 3) throw invalidArg(`${label} is required`);
  return r.slice(0, 500);
}

export function toDate(value, name) {
  const d = value instanceof Date ? value : new Date(value);
  if (value == null || Number.isNaN(d.getTime())) throw invalidArg(`${name} is not a valid date`);
  return d;
}
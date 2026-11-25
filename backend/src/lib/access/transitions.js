// backend/src/lib/access/transitions.js (do not remove this comment)

import { AXIS, ACCESS_CODES } from "./access.constants.js";
import { AuthError } from "./access.errors.js";

const table = (map) =>
  Object.freeze(
    Object.fromEntries(
      Object.entries(map).map(([from, to]) => [from, Object.freeze([...to])]),
    ),
  );

export const TRANSITIONS = Object.freeze({
  // One-way. System only.
  [AXIS.ONBOARDING]: table({
    PENDING: ["ONBOARDING"],
    ONBOARDING: ["COMPLETED"],
    COMPLETED: [],
  }),

  // Admin / system. DELETED is terminal.
  [AXIS.ACCOUNT]: table({
    ACTIVE: ["BLOCKED", "DELETED"],
    BLOCKED: ["ACTIVE", "DELETED"],
    DELETED: [],
  }),

  // Stored values only; grace is derived from dates.
  // Admin assign can reach ACTIVE from anywhere. There is no admin pause,
  // expire-now or reactivate. Only TRIALING / ACTIVE (incl. grace) can be blocked.
  [AXIS.SUBSCRIPTION]: table({
    NONE: ["TRIALING", "ACTIVE"],
    TRIALING: ["TRIALING", "ACTIVE", "EXPIRED", "BLOCKED"],
    ACTIVE: ["ACTIVE", "EXPIRED", "BLOCKED"],
    BLOCKED: ["BLOCKED", "ACTIVE", "EXPIRED"],
    EXPIRED: ["ACTIVE", "TRIALING"],
  }),

  // Razorpay webhooks only. Cancel is irreversible: a new mandate starts a
  // new Razorpay subscription, so CANCELLED/FAILED may return to PENDING.
  [AXIS.AUTOPAY]: table({
    NOT_APPLICABLE: ["PENDING"],
    PENDING: ["ENABLED", "FAILED", "CANCELLED", "NOT_APPLICABLE"],
    ENABLED: ["PAUSED", "FAILED", "CANCELLED"],
    PAUSED: ["ENABLED", "FAILED", "CANCELLED"],
    FAILED: ["ENABLED", "CANCELLED", "PENDING"],
    CANCELLED: ["PENDING"],
  }),

  // Razorpay webhooks only. B5 treats stale/out-of-order events as no-ops
  // (via canTransition) instead of errors.
  [AXIS.PAYMENT]: table({
    CREATED: ["PENDING", "AUTHORIZED", "CAPTURED", "FAILED", "CANCELLED"],
    PENDING: ["AUTHORIZED", "CAPTURED", "FAILED", "CANCELLED"],
    AUTHORIZED: ["CAPTURED", "FAILED", "CANCELLED"],
    CAPTURED: ["PARTIALLY_REFUNDED", "REFUNDED"],
    PARTIALLY_REFUNDED: ["PARTIALLY_REFUNDED", "REFUNDED"],
    FAILED: [],
    REFUNDED: [],
    CANCELLED: [],
  }),

  [AXIS.ADDON]: table({
    ACTIVE: ["EXPIRED", "REVOKED"],
    EXPIRED: ["ACTIVE"], // renewal
    REVOKED: [],
  }),
});

export function canTransition(axis, from, to) {
  const t = TRANSITIONS[axis];
  if (!t) throw new Error(`Unknown state axis: ${axis}`);
  return Array.isArray(t[from]) && t[from].includes(to);
}

export function assertTransition(axis, from, to) {
  if (!canTransition(axis, from, to)) {
    throw AuthError.fromCode(
      ACCESS_CODES.ILLEGAL_TRANSITION,
      `Illegal ${axis} transition: ${from} -> ${to}`,
      { axis, from, to },
    );
  }
}
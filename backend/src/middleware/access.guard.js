// backend/src/middleware/access.guard.js (do not remove this comment)

/**
 * Shared access-guard core.
 *
 * Loads the actor (owner or agent) plus the subscription, runs
 * evaluateAccess(), then checks the route's declared class with
 * checkRoute(). Used by requireTenant, requireUser, requireTenantOrUser,
 * requireSetupAccess and requireOnboarding.
 *
 * Reads only. Nothing here writes state.
 *
 * Sets on req (when the request is allowed):
 *   req.tenant    - owner: flattened tenant + subscription (safe fields)
 *   req.user      - agent: user record with a small tenant summary
 *   req.tenantId  - tenant ID (for scoping)
 *   req.userId    - agent ID (agents only)
 *   req.access    - the evaluateAccess() result
 */

import prisma from "../config/prisma.js";
import { error } from "../utils/response.js";
import { ROUTE_CLASS, ACCESS_CODES } from "../lib/access/access.constants.js";
import { evaluateAccess, checkRoute } from "../lib/access/evaluateAccess.js";

const GUARDABLE_CLASSES = new Set(
  Object.values(ROUTE_CLASS).filter((c) => c !== ROUTE_CLASS.PUBLIC),
);

const SUBSCRIPTION_SELECT = {
  planId: true,
  billingCycle: true,
  subscriptionStatus: true,
  planActivatedAt: true,
  planPeriodStart: true,
  planPeriodEnd: true,
  planSource: true,
  moneyReceived: true,
  graceEndsAt: true,
  autopayStatus: true,
  cancelRequestedAt: true,
  dataDeletionDate: true,
  pendingPlanId: true,
  pendingBillingCycle: true,
};

const NO_SUBSCRIPTION = Object.freeze({
  planId: null,
  billingCycle: null,
  subscriptionStatus: "NONE",
  planActivatedAt: null,
  planPeriodStart: null,
  planPeriodEnd: null,
  planSource: null,
  moneyReceived: false,
  graceEndsAt: null,
  autopayStatus: "NOT_APPLICABLE",
  cancelRequestedAt: null,
  dataDeletionDate: null,
  pendingPlanId: null,
  pendingBillingCycle: null,
});

// Safe owner fields only: no password, no integration secrets.
const OWNER_SELECT = {
  id: true,
  tenantName: true,
  email: true,
  username: true,
  phone: true,
  address: true,
  firstName: true,
  lastName: true,
  websiteUrl: true,
  industry: true,
  companySize: true,
  country: true,
  useCase: true,
  logo: true,
  timezone: true,
  onboardingStatus: true,
  accountStatus: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  createdVia: true,
  mustChangePassword: true,
  isEmailVerified: true,
  authProvider: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
};

// ── Loaders ─────────────────────────────────────────────────────

/**
 * Loads an owner and evaluates access.
 * Returns null when the tenant is missing or deleted.
 * `withPassword` is only for the setup guard (getSetupStatus needs the hash).
 */
export async function loadOwner(
  tenantId,
  { withPassword = false, now = new Date() } = {},
) {
  const row = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      ...OWNER_SELECT,
      ...(withPassword ? { password: true } : {}),
      subscription: { select: SUBSCRIPTION_SELECT },
    },
  });

  if (!row || row.deletedAt) return null;

  const { subscription, ...tenant } = row;
  const sub = subscription || NO_SUBSCRIPTION;
  const access = evaluateAccess(tenant, sub, now, { kind: "OWNER" });

  return { tenant: { ...tenant, ...sub }, access };
}

/**
 * Loads an agent plus the parent tenant and evaluates access.
 * Returns null when the agent or the tenant is missing or deleted.
 */
export async function loadAgent(userId, { now = new Date() } = {}) {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      tenantId: true,
      name: true,
      email: true,
      username: true,
      isActive: true,
      mustChangePassword: true,
      deletedAt: true,
      availabilityStatus: true,
      createdAt: true,
      updatedAt: true,
      tenant: {
        select: {
          id: true,
          tenantName: true,
          onboardingStatus: true,
          accountStatus: true,
          mustChangePassword: true,
          deletedAt: true,
          subscription: { select: SUBSCRIPTION_SELECT },
        },
      },
    },
  });

  if (!row || row.deletedAt || !row.tenant || row.tenant.deletedAt) return null;

  const { tenant: tenantRow, ...userFields } = row;
  const { subscription, ...tenant } = tenantRow;
  const sub = subscription || NO_SUBSCRIPTION;

  const access = evaluateAccess(tenant, sub, now, {
    kind: "AGENT",
    isActive: row.isActive,
    mustChangePassword: row.mustChangePassword,
    deletedAt: row.deletedAt,
  });

  return {
    user: {
      ...userFields,
      tenant: {
        id: tenant.id,
        tenantName: tenant.tenantName,
        onboardingStatus: tenant.onboardingStatus,
        accountStatus: tenant.accountStatus,
      },
    },
    access,
  };
}

// ── Verdicts ────────────────────────────────────────────────────

export const invalidSession = (res) =>
  error(res, "Invalid credentials", 401, ACCESS_CODES.INVALID_CREDENTIALS);

export const denyAccess = (res, verdict) =>
  error(res, verdict.message, verdict.status || 403, verdict.code || null);

/**
 * Decides whether `access` may use a route of `routeClass`.
 *  - A forced password change blocks everything except routes that
 *    opt in with allowPasswordChange.
 *  - Agents never get BILLING_ALLOWED or SETUP routes (owner only);
 *    that check runs after the block/expiry codes so those win.
 */
export function verdictFor(access, routeClass, options = {}, isAgent = false) {
  if (access.passwordChangeOnly && !options.allowPasswordChange) {
    return {
      allowed: false,
      status: 403,
      code: ACCESS_CODES.PASSWORD_CHANGE_REQUIRED,
      message:
        access.message || "You must change your password before continuing.",
    };
  }

  const verdict = checkRoute(access, routeClass);
  if (!verdict.allowed) return verdict;

  if (
    isAgent &&
    (routeClass === ROUTE_CLASS.BILLING_ALLOWED ||
      routeClass === ROUTE_CLASS.SETUP)
  ) {
    return {
      allowed: false,
      status: 403,
      code: null,
      message: "This area is available to the account owner only.",
    };
  }

  return { allowed: true };
}

const assertGuardableClass = (routeClass) => {
  if (!GUARDABLE_CLASSES.has(routeClass)) {
    throw new Error(`Invalid route class for an access guard: ${routeClass}`);
  }
};

// ── Per-actor checks (return true when the request may continue) ─

async function passOwner(req, res, routeClass, options) {
  try {
    const loaded = await loadOwner(req.actorId);
    if (!loaded) {
      invalidSession(res);
      return false;
    }

    const verdict = verdictFor(loaded.access, routeClass, options, false);
    if (!verdict.allowed) {
      denyAccess(res, verdict);
      return false;
    }

    req.tenant = loaded.tenant;
    req.tenantId = loaded.tenant.id;
    req.access = loaded.access;
    return true;
  } catch (err) {
    console.error("[access.guard] owner check failed:", err);
    error(res, "Failed to verify tenant account", 500);
    return false;
  }
}

async function passAgent(req, res, routeClass, options) {
  try {
    const loaded = await loadAgent(req.actorId);
    if (!loaded) {
      invalidSession(res);
      return false;
    }

    const verdict = verdictFor(loaded.access, routeClass, options, true);
    if (!verdict.allowed) {
      denyAccess(res, verdict);
      return false;
    }

    req.user = loaded.user;
    req.userId = loaded.user.id;
    req.tenantId = loaded.user.tenantId;
    req.access = loaded.access;
    return true;
  } catch (err) {
    console.error("[access.guard] agent check failed:", err);
    error(res, "Failed to verify agent account", 500);
    return false;
  }
}

// ── Guard factories ─────────────────────────────────────────────

export const ownerGuard = (routeClass, options = {}) => {
  assertGuardableClass(routeClass);
  return async (req, res, next) => {
    if (req.actorType !== "TENANT") {
      return error(res, "Tenant access required", 403);
    }
    if (await passOwner(req, res, routeClass, options)) return next();
  };
};

export const agentGuard = (routeClass, options = {}) => {
  assertGuardableClass(routeClass);
  return async (req, res, next) => {
    if (req.actorType !== "USER") {
      return error(res, "Agent access required", 403);
    }
    if (await passAgent(req, res, routeClass, options)) return next();
  };
};

export const eitherGuard = (routeClass, options = {}) => {
  assertGuardableClass(routeClass);
  return async (req, res, next) => {
    if (req.actorType === "TENANT") {
      if (await passOwner(req, res, routeClass, options)) return next();
      return;
    }
    if (req.actorType === "USER") {
      if (await passAgent(req, res, routeClass, options)) return next();
      return;
    }
    return error(res, "Access denied. Tenants and agents only.", 403);
  };
};
// backend/src/lib/access/evaluateAccess.js (do not remove this comment)

import {
  ACCOUNT,
  ONBOARDING,
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
  ACCESS_CODES,
  ACCESS_HTTP_STATUS,
  ROUTE_CLASS,
} from "./access.constants.js";

const ms = (d) => (d == null ? null : new Date(d).getTime());

// Stored status + dates -> what the subscription is right now.
// state is one of NONE | TRIALING | ACTIVE | GRACE_PERIOD | BLOCKED | EXPIRED.
export function effectiveSubscription(subscription, now = new Date()) {
  const t = ms(now);
  const status = subscription?.subscriptionStatus ?? SUBSCRIPTION.NONE;
  const end = ms(subscription?.planPeriodEnd);
  const graceEnd = ms(subscription?.graceEndsAt);
  const out = (state, extra = {}) => ({ state, inGrace: false, paidThrough: false, ...extra });

  switch (status) {
    case SUBSCRIPTION.NONE:
      return out(SUBSCRIPTION.NONE);

    case SUBSCRIPTION.TRIALING:
      // A trial always has an end date. Missing end fails closed. No grace for trials.
      return end != null && t <= end ? out(SUBSCRIPTION.TRIALING) : out(SUBSCRIPTION.EXPIRED);

    case SUBSCRIPTION.ACTIVE:
      // null end = "no expiry" (admin-assigned only; the writer enforces that).
      if (end == null || t <= end) return out(SUBSCRIPTION.ACTIVE);
      if (graceEnd != null && t <= graceEnd) return out(SUBSCRIPTION_GRACE, { inGrace: true });
      return out(SUBSCRIPTION.EXPIRED);

    case SUBSCRIPTION.BLOCKED:
      // Access continues to the paid-through date. Missing end fails closed.
      return out(SUBSCRIPTION.BLOCKED, { paidThrough: end != null && t <= end });

    case SUBSCRIPTION.EXPIRED:
    default:
      return out(SUBSCRIPTION.EXPIRED);
  }
}

export const isSubscriptionOperational = (eff) =>
  eff.state === SUBSCRIPTION.TRIALING ||
  eff.state === SUBSCRIPTION.ACTIVE ||
  eff.state === SUBSCRIPTION_GRACE ||
  (eff.state === SUBSCRIPTION.BLOCKED && eff.paidThrough);

const DEFAULTS = {
  canLogin: false,
  canUseApp: false,      // FULL_APP routes
  canUseBilling: false,  // BILLING_ALLOWED routes (owner only)
  canUseSetup: false,    // SETUP routes (signup completion, profile wizard)
  passwordChangeOnly: false,
  agentLocked: false,    // agent may log in but only sees the "ask your owner" screen
  code: null,
  message: null,
  notice: null,
};

function build(state, subscriptionState, o) {
  const r = { ...DEFAULTS, ...o, state, reason: state, subscriptionState };
  r.billingOnly = r.canUseBilling && !r.canUseApp;
  return Object.freeze(r);
}

/**
 * First match wins (design section 4).
 *
 * @param tenant       { onboardingStatus, accountStatus, mustChangePassword, deletedAt }
 * @param subscription { subscriptionStatus, planPeriodEnd, graceEndsAt } | null
 * @param now          Date
 * @param actor        { kind: "OWNER" } or
 *                     { kind: "AGENT", isActive, mustChangePassword, deletedAt }
 *
 * Callers verify the password BEFORE using any state/code from here, so a
 * stranger can never learn an account's state.
 */
export function evaluateAccess(tenant, subscription, now = new Date(), actor = { kind: "OWNER" }) {
  const isAgent = actor?.kind === "AGENT";
  const sub = effectiveSubscription(subscription, now);
  const out = (state, o) => build(state, sub.state, o);

  // 1. Deleted: indistinguishable from a wrong password.
  if (!tenant || tenant.accountStatus === ACCOUNT.DELETED || tenant.deletedAt || (isAgent && actor.deletedAt)) {
    return out("DELETED", {
      code: ACCESS_CODES.INVALID_CREDENTIALS,
      message: "Invalid credentials",
    });
  }

  // 2. Blocked account: nobody logs in.
  if (tenant.accountStatus === ACCOUNT.BLOCKED) {
    return out("BLOCKED", {
      code: ACCESS_CODES.ACCOUNT_BLOCKED,
      message: "This account has been blocked. Please contact support.",
    });
  }

  if (isAgent) {
    if (actor.isActive === false) {
      return out("USER_DEACTIVATED", {
        code: ACCESS_CODES.USER_DEACTIVATED,
        message: "Your account has been deactivated. Please contact your admin.",
      });
    }
    // Agents exist only after the tenant is COMPLETED.
    if (tenant.onboardingStatus !== ONBOARDING.COMPLETED) {
      return out("NOT_OPERATIONAL", {
        code: ACCESS_CODES.ACCOUNT_NOT_OPERATIONAL,
        message: "Your organization is not set up yet.",
      });
    }
  }

  // 3. Forced password change (restricted token; only change-password works).
  const mustChange = isAgent ? !!actor.mustChangePassword : !!tenant.mustChangePassword;
  if (mustChange) {
    return out("PASSWORD_CHANGE", {
      canLogin: true,
      passwordChangeOnly: true,
      code: ACCESS_CODES.PASSWORD_CHANGE_REQUIRED,
      message: "You must change your password before continuing.",
    });
  }

  // 4. Signup not finished: setup-only token.
  // PENDING tenants, or ONBOARDING tenants who have not finished step 5 wizard yet (< 6)
  if (
    tenant.onboardingStatus === ONBOARDING.PENDING ||
    (tenant.onboardingStatus === ONBOARDING.ONBOARDING && (tenant.onboardingStep || 1) < 6)
  ) {
    return out("SETUP", {
      canLogin: true,
      canUseSetup: true,
      code: ACCESS_CODES.SETUP_REQUIRED,
      message: "Complete your signup to continue.",
    });
  }

  // 5. No plan yet (ONBOARDING, or an inconsistent COMPLETED with no subscription: fail closed).
  if (sub.state === SUBSCRIPTION.NONE) {
    return out("PLAN_REQUIRED", {
      canLogin: true,
      canUseSetup: true,
      canUseBilling: true,
      code: ACCESS_CODES.PLAN_REQUIRED,
      message: "Choose a plan to continue.",
    });
  }

  // 6. Trialing, active or in grace: full access.
  if (
    sub.state === SUBSCRIPTION.TRIALING ||
    sub.state === SUBSCRIPTION.ACTIVE ||
    sub.state === SUBSCRIPTION_GRACE
  ) {
    return out("FULL", {
      canLogin: true,
      canUseApp: true,
      canUseBilling: !isAgent,
      canUseSetup: !isAgent,
    });
  }

  // 7. Subscription blocked, still inside the paid period: full access.
  if (sub.state === SUBSCRIPTION.BLOCKED && sub.paidThrough) {
    return out("FULL_SUBSCRIPTION_BLOCKED", {
      canLogin: true,
      canUseApp: true,
      canUseBilling: !isAgent,
      canUseSetup: !isAgent,
      notice: ACCESS_CODES.SUBSCRIPTION_BLOCKED,
    });
  }

  // 8. Expired, or blocked past the paid-through date.
  const blocked = sub.state === SUBSCRIPTION.BLOCKED;
  const code = blocked ? ACCESS_CODES.SUBSCRIPTION_BLOCKED : ACCESS_CODES.ACCOUNT_NOT_OPERATIONAL;
  if (isAgent) {
    return out("LOCKED_AGENT", {
      canLogin: true,
      agentLocked: true,
      code,
      message: "Your organization's plan is not active. Ask your account owner to renew.",
    });
  }
  return out("BILLING_ONLY", {
    canLogin: true,
    canUseBilling: true,
    code,
    message: blocked
      ? "Your subscription has been blocked. Choose another plan to continue."
      : "Your plan has expired. Renew to continue.",
  });
}

/**
 * Route-class gate. Returns { allowed, code, message, status }.
 * AUTH_ONLY is allowed in every state that can log in (logout, refresh,
 * /me and change-password must always work, including for a setup-only token).
 */
export function checkRoute(access, routeClass) {
  const ok = { allowed: true, code: null, message: null, status: 200 };
  let allowed;
  switch (routeClass) {
    case ROUTE_CLASS.PUBLIC: return ok;
    case ROUTE_CLASS.AUTH_ONLY: allowed = access.canLogin; break;
    case ROUTE_CLASS.SETUP: allowed = access.canUseSetup; break;
    case ROUTE_CLASS.BILLING_ALLOWED: allowed = access.canUseBilling; break;
    case ROUTE_CLASS.FULL_APP: allowed = access.canUseApp; break;
    default: throw new Error(`Unknown route class: ${routeClass}`); // programming error, fail loudly
  }
  if (allowed) return ok;

  const code = access.code || ACCESS_CODES.ACCOUNT_NOT_OPERATIONAL;
  return {
    allowed: false,
    code,
    message: access.message || "Access denied",
    status: ACCESS_HTTP_STATUS[code] ?? 403,
  };
}
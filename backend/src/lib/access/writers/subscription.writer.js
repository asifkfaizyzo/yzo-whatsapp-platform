// backend/src/lib/access/writers/subscription.writer.js (do not remove this comment)

import { AXIS, SUBSCRIPTION, PLAN_SOURCE } from "../access.constants.js";
import { assertTransition } from "../transitions.js";
import { effectiveSubscription } from "../evaluateAccess.js";
import { getAccessSettings } from "../settings.js";
import {
  assertInTx, lockSubscription, addDays, toDate,
  invalidArg, illegalState, requireReason,
} from "./writer.shared.js";

// Never select the merchant-gateway secrets that live on this row.
const SUB_SELECT = {
  tenantId: true, planId: true, currentPlan: true, billingCycle: true,
  planActivatedAt: true, subscriptionStatus: true, planSource: true,
  moneyReceived: true, planPeriodStart: true, planPeriodEnd: true,
  graceEndsAt: true, gracePeriodDays: true, autopayStatus: true,
  razorpaySubscriptionId: true, cancelRequestedAt: true,
  subscriptionBlockedAt: true, subscriptionBlockReason: true,
};

const BLOCK_CLEARED = {
  subscriptionBlockedAt: null,
  subscriptionBlockedBy: null,
  subscriptionBlockReason: null,
};

async function loadSub(tx, tenantId) {
  assertInTx(tx);
  // Make sure the row exists (idempotent), then lock it.
  await tx.tenantSubscription.createMany({ data: [{ tenantId }], skipDuplicates: true });
  await lockSubscription(tx, tenantId);
  return tx.tenantSubscription.findUnique({ where: { tenantId }, select: SUB_SELECT });
}

const save = (tx, tenantId, data) =>
  tx.tenantSubscription.update({ where: { tenantId }, data, select: SUB_SELECT });

// graceEndsAt = paid-through + grace days. Trials and no-expiry plans get none.
export function computeGraceEndsAt({ periodEnd, planSource, graceDays, defaultGraceDays }) {
  if (!periodEnd || planSource === PLAN_SOURCE.TRIAL) return null;
  const days = graceDays ?? defaultGraceDays; // 0 is a valid per-tenant value
  return days > 0 ? addDays(periodEnd, days) : null;
}

// ---- NONE | EXPIRED -> TRIALING ----
// The one-trial-per-email check and AutoPay (card trial) are the caller's job.
export async function startTrial(tx, tenantId, { planId, planName, billingCycle, periodStart, periodEnd }, now = new Date()) {
  const cur = await loadSub(tx, tenantId);
  if (cur.subscriptionStatus === SUBSCRIPTION.TRIALING) {
    throw illegalState("A trial is already running");
  }
  assertTransition(AXIS.SUBSCRIPTION, cur.subscriptionStatus, SUBSCRIPTION.TRIALING);

  const start = toDate(periodStart, "periodStart");
  const end = toDate(periodEnd, "periodEnd");
  if (end <= start) throw invalidArg("Trial end must be after trial start");

  const subscription = await save(tx, tenantId, {
    subscriptionStatus: SUBSCRIPTION.TRIALING,
    planId,
    currentPlan: planName ?? null,
    billingCycle,
    planSource: PLAN_SOURCE.TRIAL,
    moneyReceived: false,
    planActivatedAt: now,
    planPeriodStart: start,
    planPeriodEnd: end,
    graceEndsAt: null,
    cancelRequestedAt: null,
    cancellationReason: null,
    dataDeletionDate: null,
    ...BLOCK_CLEARED,
  });
  return { before: cur.subscriptionStatus, subscription };
}

// ---- any -> ACTIVE (purchase, autopay charge, trial conversion, admin assign) ----
// periodEnd = null means "no expiry" and is allowed only for ADMIN_ASSIGNED.
// graceDaysOverride: undefined keeps the tenant's current override, null clears it.
export async function activateSubscription(tx, tenantId, input, now = new Date()) {
  const {
    planId, planName, billingCycle, periodStart,
    periodEnd = null, planSource, moneyReceived, graceDaysOverride,
  } = input;

  if (!planId) throw invalidArg("planId is required");
  if (!Object.values(PLAN_SOURCE).includes(planSource) || planSource === PLAN_SOURCE.TRIAL) {
    throw invalidArg("planSource must be PURCHASE or ADMIN_ASSIGNED (use startTrial for trials)");
  }
  if (periodEnd == null && planSource !== PLAN_SOURCE.ADMIN_ASSIGNED) {
    throw invalidArg("Only admin-assigned plans can have no expiry");
  }

  const cur = await loadSub(tx, tenantId);
  assertTransition(AXIS.SUBSCRIPTION, cur.subscriptionStatus, SUBSCRIPTION.ACTIVE);

  const start = toDate(periodStart ?? now, "periodStart");
  const end = periodEnd == null ? null : toDate(periodEnd, "periodEnd");
  if (end && end <= start) throw invalidArg("Period end must be after period start");

  const settings = await getAccessSettings({ db: tx });
  const overrideDays = graceDaysOverride !== undefined ? graceDaysOverride : cur.gracePeriodDays;
  const isRenewal = cur.subscriptionStatus === SUBSCRIPTION.ACTIVE && cur.planId === planId;

  const data = {
    subscriptionStatus: SUBSCRIPTION.ACTIVE,
    planId,
    currentPlan: planName ?? cur.currentPlan,
    billingCycle: billingCycle ?? cur.billingCycle,
    planSource,
    moneyReceived: !!moneyReceived || (isRenewal && cur.moneyReceived),
    planActivatedAt: isRenewal && cur.planActivatedAt ? cur.planActivatedAt : now,
    planPeriodStart: start,
    planPeriodEnd: end,
    graceEndsAt: computeGraceEndsAt({
      periodEnd: end, planSource, graceDays: overrideDays, defaultGraceDays: settings.defaultGraceDays,
    }),
    cancelRequestedAt: null,
    cancellationReason: null,
    dataDeletionDate: null,
    ...BLOCK_CLEARED,
  };
  if (graceDaysOverride !== undefined) data.gracePeriodDays = graceDaysOverride;

  const subscription = await save(tx, tenantId, data);
  return { before: cur.subscriptionStatus, wasRenewal: isRenewal, subscription };
}

// ---- Extend paid period (TRIALING, ACTIVE incl. grace, BLOCKED stays blocked) ----
export async function extendPeriod(tx, tenantId, { newPeriodEnd }, now = new Date()) {
  const cur = await loadSub(tx, tenantId);
  const eff = effectiveSubscription(cur, now);
  const status = cur.subscriptionStatus;

  if (![SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE, SUBSCRIPTION.BLOCKED].includes(status) ||
      eff.state === SUBSCRIPTION.EXPIRED) {
    throw illegalState("This subscription has expired. Use Assign plan instead.", { status: eff.state });
  }
  if (!cur.planPeriodEnd) throw invalidArg("This plan has no expiry date to extend");

  const end = toDate(newPeriodEnd, "newPeriodEnd");
  if (end <= cur.planPeriodEnd) throw invalidArg("The new end date must be after the current one");
  if (end <= now) throw invalidArg("The new end date must be in the future");

  assertTransition(AXIS.SUBSCRIPTION, status, status); // same-state write

  const settings = await getAccessSettings({ db: tx });
  const subscription = await save(tx, tenantId, {
    planPeriodEnd: end,
    graceEndsAt:
      status === SUBSCRIPTION.TRIALING
        ? null
        : computeGraceEndsAt({
            periodEnd: end, planSource: cur.planSource,
            graceDays: cur.gracePeriodDays, defaultGraceDays: settings.defaultGraceDays,
          }),
  });
  return { before: status, subscription };
}

// ---- Set / lengthen grace (never shorten; trials excluded) ----
export async function setGraceDays(tx, tenantId, { days }, now = new Date()) {
  const cur = await loadSub(tx, tenantId);
  if (cur.subscriptionStatus === SUBSCRIPTION.NONE) throw illegalState("No subscription to set grace on");
  if (cur.subscriptionStatus === SUBSCRIPTION.TRIALING || cur.planSource === PLAN_SOURCE.TRIAL) {
    throw illegalState("Trials do not have a grace period");
  }
  if (!cur.planPeriodEnd) throw invalidArg("This plan has no expiry date, so grace does not apply");
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw invalidArg("Grace must be a whole number of days between 1 and 365");
  }

  const settings = await getAccessSettings({ db: tx });
  const effective = cur.gracePeriodDays ?? settings.defaultGraceDays;
  if (days <= effective) {
    throw invalidArg(`Grace can only be lengthened (currently ${effective} days)`);
  }

  const graceEndsAt = addDays(cur.planPeriodEnd, days);
  const data = { gracePeriodDays: days, graceEndsAt };

  // A lapsed payer already persisted as EXPIRED comes back into grace.
  let to = cur.subscriptionStatus;
  if (to === SUBSCRIPTION.EXPIRED && graceEndsAt > now) {
    assertTransition(AXIS.SUBSCRIPTION, to, SUBSCRIPTION.ACTIVE);
    to = SUBSCRIPTION.ACTIVE;
    data.subscriptionStatus = to;
  }
  const subscription = await save(tx, tenantId, data);
  return { before: cur.subscriptionStatus, subscription };
}

// ---- Block subscription: TRIALING | ACTIVE | in grace -> BLOCKED ----
export async function blockSubscription(tx, tenantId, { reason, actorId = null }, now = new Date()) {
  const why = requireReason(reason, "A block reason");
  const cur = await loadSub(tx, tenantId);
  const eff = effectiveSubscription(cur, now);

  if (![SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE].includes(cur.subscriptionStatus) ||
      eff.state === SUBSCRIPTION.EXPIRED) {
    throw illegalState("Only a trialing, active or in-grace subscription can be blocked", { status: eff.state });
  }
  if (!cur.planPeriodEnd) {
    // "Access until paid-through" has no meaning without a date.
    throw invalidArg("This plan has no expiry date. Block the account instead, or assign a plan with an end date.");
  }
  assertTransition(AXIS.SUBSCRIPTION, cur.subscriptionStatus, SUBSCRIPTION.BLOCKED);

  const subscription = await save(tx, tenantId, {
    subscriptionStatus: SUBSCRIPTION.BLOCKED,
    subscriptionBlockedAt: now,
    subscriptionBlockedBy: actorId ? String(actorId) : null,
    subscriptionBlockReason: why,
  });
  return { before: cur.subscriptionStatus, subscription };
}

// ---- Unblock: ACTIVE inside the paid period, otherwise EXPIRED ----
// The cancelled mandate is never restored.
export async function unblockSubscription(tx, tenantId, now = new Date()) {
  const cur = await loadSub(tx, tenantId);
  if (cur.subscriptionStatus !== SUBSCRIPTION.BLOCKED) {
    throw illegalState("This subscription is not blocked");
  }
  const to = cur.planPeriodEnd && now <= cur.planPeriodEnd ? SUBSCRIPTION.ACTIVE : SUBSCRIPTION.EXPIRED;
  assertTransition(AXIS.SUBSCRIPTION, SUBSCRIPTION.BLOCKED, to);

  const subscription = await save(tx, tenantId, { subscriptionStatus: to, ...BLOCK_CLEARED });
  return { before: SUBSCRIPTION.BLOCKED, to, subscription };
}

// ---- Aging: persist EXPIRED once the dates say so. Not-yet-due is a no-op. ----
export async function markExpiredIfDue(tx, tenantId, now = new Date()) {
  const cur = await loadSub(tx, tenantId);
  if (![SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE].includes(cur.subscriptionStatus)) {
    return { changed: false, status: cur.subscriptionStatus };
  }
  if (effectiveSubscription(cur, now).state !== SUBSCRIPTION.EXPIRED) {
    return { changed: false, status: cur.subscriptionStatus };
  }
  assertTransition(AXIS.SUBSCRIPTION, cur.subscriptionStatus, SUBSCRIPTION.EXPIRED);
  const subscription = await save(tx, tenantId, { subscriptionStatus: SUBSCRIPTION.EXPIRED });
  return { changed: true, before: cur.subscriptionStatus, subscription };
}
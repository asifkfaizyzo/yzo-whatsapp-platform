// backend/src/lib/billingPeriod.js (do not remove this comment)
import crypto from "crypto";
import razorpay from "../config/razorpay.js";
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";
import { HttpError } from "./utils/http.error.js";
import { computeTaxPaise, getGSTConfig } from "./billing.js";

const DAY_MS = 86_400_000;

export function addDays(date, days) {
  return new Date(new Date(date).getTime() + Number(days) * DAY_MS);
}

export function addMonthsUTC(date, count) {
  const d = new Date(date);
  const targetMonth = d.getUTCMonth() + Number(count);
  const targetYear = d.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normMonth = ((targetMonth % 12) + 12) % 12;
  const originalDay = d.getUTCDate();

  // Find max days in target month
  const maxDays = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(originalDay, maxDays);

  return new Date(
    Date.UTC(
      targetYear,
      normMonth,
      targetDay,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  );
}

export function addCycleDuration(startDate, billingCycle) {
  const start = new Date(startDate);
  switch (billingCycle) {
    case "QUARTERLY":
      return addMonthsUTC(start, 3);
    case "ANNUAL":
      return addMonthsUTC(start, 12);
    case "MONTHLY":
    default:
      return addMonthsUTC(start, 1);
  }
}

/**
 * Returns integer PAISE price for a specific billing cycle of a plan.
 */
export function getPlanPriceForCycle(plan, billingCycle) {
  if (!plan) return 0;
  switch (billingCycle) {
    case "QUARTERLY":
      return plan.quarterlyPrice !== null && plan.quarterlyPrice !== undefined
        ? Number(plan.quarterlyPrice)
        : Math.round(Number(plan.monthlyPrice || 0) * 3);
    case "ANNUAL":
      return plan.annualPrice !== null && plan.annualPrice !== undefined
        ? Number(plan.annualPrice)
        : Math.round(Number(plan.monthlyPrice || 0) * 12);
    case "MONTHLY":
    default:
      return Number(plan.monthlyPrice || 0);
  }
}

/**
 * Returns integer PAISE monthly-equivalent price.
 */
export function monthlyEquivalent(pricePaise, billingCycle) {
  const p = Math.max(0, Number(pricePaise || 0));
  switch (billingCycle) {
    case "QUARTERLY":
      return Math.round(p / 3);
    case "ANNUAL":
      return Math.round(p / 12);
    case "MONTHLY":
    default:
      return p;
  }
}

export function getMonthlyEquivalentPrice(plan, billingCycle = "MONTHLY") {
  const price = getPlanPriceForCycle(plan, billingCycle);
  return monthlyEquivalent(price, billingCycle);
}

export function isPlanOfferExpired(plan, now = new Date()) {
  if (!plan?.offerValidUntil) return false;
  return new Date(plan.offerValidUntil).getTime() <= now.getTime();
}

/**
 * Validates whether a plan is purchasable by this tenant for the given cycle.
 *
 * Options:
 *  - currentPlanId / currentBillingCycle: the plan and cycle the tenant is paying for now.
 *    The caller passes them only while the subscription is ACTIVE or in grace.
 *  - pendingPlanId / pendingBillingCycle: the plan an admin staged for this tenant.
 *
 * CUSTOM plans are never self-serve. They can be bought only when staged for this
 * tenant, or as a renewal of the plan the tenant is already on. A CUSTOM plan is
 * bought on a fixed cycle: the staged cycle, or the current cycle for a renewal.
 * HIDDEN regular plans stay purchasable (shareable direct link).
 */
export function assertPlanPurchasable(
  plan,
  billingCycle,
  {
    now = new Date(),
    currentPlanId = null,
    currentBillingCycle = null,
    pendingPlanId = null,
    pendingBillingCycle = null,
  } = {},
) {
  if (!plan) {
    throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");
  }
  const isRenewal = Boolean(currentPlanId) && plan.id === currentPlanId;
  const isStaged = Boolean(pendingPlanId) && plan.id === pendingPlanId;
  const isCustom = plan.planType === "CUSTOM";

  // Checked first so a tenant gets the same answer for any CUSTOM plan that is not theirs.
  if (isCustom && !isStaged && !isRenewal) {
    throw new HttpError(
      403,
      "This custom plan is not available for your account",
      "CUSTOM_PLAN_UNAUTHORIZED",
    );
  }
  // A deprecated (INACTIVE) plan can still be renewed by the tenant already on it.
  // An ARCHIVED plan is never purchasable.
  if (!(plan.status === "ACTIVE" || (plan.status === "INACTIVE" && isRenewal))) {
    throw new HttpError(
      400,
      "This plan is not available for purchase",
      "PLAN_NOT_ACTIVE",
    );
  }
  if (isCustom) {
    // The staged cycle wins when the staged plan is also the current plan:
    // the admin chose that cycle on purpose.
    const lockedCycle = isStaged ? pendingBillingCycle : currentBillingCycle;
    if (billingCycle !== lockedCycle) {
      throw new HttpError(
        400,
        lockedCycle
          ? `This plan can only be purchased on the ${lockedCycle} billing cycle`
          : "The billing cycle for this plan could not be confirmed. Please contact support.",
        "CYCLE_LOCKED",
      );
    }
  }
  // A renewing tenant keeps their price even after the promo window closes.
  if (!isRenewal && isPlanOfferExpired(plan, now)) {
    throw new HttpError(
      400,
      "The promotional offer for this plan has expired",
      "PLAN_OFFER_EXPIRED",
    );
  }

  // Ensure the requested billing cycle is supported
  if (
    billingCycle === "QUARTERLY" &&
    plan.quarterlyPrice == null
  ) {
    throw new HttpError(
      400,
      "Quarterly billing is not offered for this plan",
      "CYCLE_NOT_OFFERED",
    );
  }
  if (
    billingCycle === "ANNUAL" &&
    plan.annualPrice == null
  ) {
    throw new HttpError(
      400,
      "Annual billing is not offered for this plan",
      "CYCLE_NOT_OFFERED",
    );
  }
}

/**
 * True when buying `newPlan` on `newCycle` costs more (list price, paise, before GST)
 * than the plan and cycle the tenant is on now. Raw numbers on purpose: a longer cycle
 * (monthly -> annual) counts as an upgrade.
 */
export function isPriceIncrease(oldPlan, oldCycle, newPlan, newCycle) {
  if (!oldPlan || !newPlan) return false;
  return getPlanPriceForCycle(newPlan, newCycle) > getPlanPriceForCycle(oldPlan, oldCycle);
}


/**
 * Computes periodStart and periodEnd for subscription activation (design §3.4).
 *  - Paid on time (before the period end): the new period starts at the old period end.
 *  - Paid inside grace:
 *      isUpgrade false -> starts at the old period end, so the overdue days are deducted.
 *      isUpgrade true  -> starts now, so the overdue days are forgiven.
 *      (If deducting would leave no time, it starts now.)
 *  - Anything else (trial, expired, blocked, no subscription): starts now.
 * Also returns graceDaysDeducted / graceDaysForgiven for reporting.
 */
export function computeActivationPeriod(
  currentSubscription,
  billingCycle,
  now = new Date(),
  { isUpgrade = false } = {},
) {
  const sub = currentSubscription;
  const end = sub?.planPeriodEnd ? new Date(sub.planPeriodEnd) : null;
  const active = sub?.subscriptionStatus === "ACTIVE" && end;
  const onTime = Boolean(active) && end.getTime() > now.getTime();
  const inGrace =
    Boolean(active) &&
    !onTime &&
    Boolean(sub.graceEndsAt) &&
    new Date(sub.graceEndsAt).getTime() > now.getTime();


  let periodStart = now;
  let graceDaysDeducted = 0;
  let graceDaysForgiven = 0;


  if (onTime) {
    periodStart = end;
  } else if (inGrace) {
    const overdueDays = Math.ceil((now.getTime() - end.getTime()) / DAY_MS);
    const anchoredEnd = addCycleDuration(end, billingCycle);
    if (!isUpgrade && anchoredEnd.getTime() > now.getTime()) {
      periodStart = end;
      graceDaysDeducted = overdueDays;
    } else {
      graceDaysForgiven = overdueDays;
    }
  }


  const periodEnd = addCycleDuration(periodStart, billingCycle);
  return { periodStart, periodEnd, graceDaysDeducted, graceDaysForgiven };
}

export function extractAddOnUnits(addOn) {
  const raw = addOn?.entitlementValue ?? addOn?.amountPerUnit;
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (
    typeof raw === "string" &&
    raw.trim() !== "" &&
    !Number.isNaN(Number(raw))
  ) {
    return Number(raw);
  }
  if (raw && typeof raw === "object") {
    return Number(raw.amount ?? raw.value ?? 1);
  }
  return 1;
}

export function verifyRazorpayHmac(
  dataString,
  signature,
  secret = process.env.RAZORPAY_KEY_SECRET,
) {
  if (!signature || !dataString || !secret) return false;
  try {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(dataString)
      .digest("hex");
    return crypto.timingSafeEqual(
      Buffer.from(signature, "utf8"),
      Buffer.from(expected, "utf8"),
    );
  } catch {
    return false;
  }
}

/**
 * Resolves or creates a Razorpay Plan entity matching the plan price & cycle in paise.
 */
export async function getOrCreateRazorpayPlanForSubscriptionPlan(
  plan,
  billingCycle,
  forceRecreate = false,
) {
  const cycleField =
    billingCycle === "ANNUAL"
      ? "razorpayAnnualPlanId"
      : billingCycle === "QUARTERLY"
        ? "razorpayQuarterlyPlanId"
        : "razorpayMonthlyPlanId";

  let rzpPlanId = forceRecreate ? null : plan[cycleField];
  const gstConfig = await getGSTConfig();
  const basePricePaise = getPlanPriceForCycle(plan, billingCycle);
  const tax = computeTaxPaise(basePricePaise, gstConfig);
  const expectedTotalPaise = tax.totalAmount;

  if (rzpPlanId) {
    try {
      const existing = await razorpay.plans.fetch(rzpPlanId);
      if (
        existing &&
        existing.item &&
        Number(existing.item.amount) === expectedTotalPaise
      ) {
        return rzpPlanId;
      }
      logger.info("Razorpay plan amount mismatch — creating updated plan", {
        planId: plan.id,
        rzpPlanId,
        expected: expectedTotalPaise,
        found: existing?.item?.amount,
      });
    } catch (err) {
      logger.warn("Razorpay plan fetch failed, will recreate", {
        rzpPlanId,
        error: err?.message,
      });
    }
  }

  const period = billingCycle === "ANNUAL" ? "yearly" : "monthly";
  const interval = billingCycle === "QUARTERLY" ? 3 : 1;

  const created = await razorpay.plans.create({
    period,
    interval,
    item: {
      name: `${plan.name} (${billingCycle})`,
      amount: expectedTotalPaise,
      currency: "INR",
      description: plan.description
        ? plan.description.slice(0, 200)
        : `${plan.name} subscription`,
    },
    notes: {
      platformPlanId: plan.id,
      billingCycle,
    },
  });

  await prisma.subscriptionPlan.update({
    where: { id: plan.id },
    data: { [cycleField]: created.id },
  });

  return created.id;
}

/**
 * Resolves or creates a Razorpay Plan entity for a recurring PlanAddOn.
 */
export async function getOrCreateRazorpayPlanForAddOn(
  addOn,
  forceRecreate = false,
) {
  let rzpPlanId = forceRecreate ? null : addOn.razorpayPlanId;
  const gstConfig = await getGSTConfig();
  const basePricePaise = Number(addOn.price || 0);
  const tax = computeTaxPaise(basePricePaise, gstConfig);
  const expectedTotalPaise = tax.totalAmount;

  if (rzpPlanId) {
    try {
      const existing = await razorpay.plans.fetch(rzpPlanId);
      if (
        existing &&
        existing.item &&
        Number(existing.item.amount) === expectedTotalPaise
      ) {
        return rzpPlanId;
      }
    } catch (err) {
      logger.warn("Razorpay add-on plan fetch failed, recreating", {
        rzpPlanId,
        error: err?.message,
      });
    }
  }

  const period = addOn.billingCycle === "ANNUAL" ? "yearly" : "monthly";
  const interval = addOn.billingCycle === "QUARTERLY" ? 3 : 1;

  const created = await razorpay.plans.create({
    period,
    interval,
    item: {
      name: `${addOn.name} (${addOn.billingCycle})`,
      amount: expectedTotalPaise,
      currency: "INR",
      description: addOn.description
        ? addOn.description.slice(0, 200)
        : `${addOn.name} add-on`,
    },
    notes: {
      platformAddOnId: addOn.id,
      billingCycle: addOn.billingCycle,
    },
  });

  await prisma.planAddOn.update({
    where: { id: addOn.id },
    data: { razorpayPlanId: created.id },
  });

  return created.id;
}

export async function cancelRazorpaySubscriptionBestEffort(
  razorpaySubscriptionId,
  { atCycleEnd = false } = {},
) {
  if (!razorpaySubscriptionId) return { success: true };
  try {
    const res = await razorpay.subscriptions.cancel(
      razorpaySubscriptionId,
      atCycleEnd,
    );
    return { success: true, res };
  } catch (err) {
    logger.warn("Razorpay cancel direct call failed", {
      razorpaySubscriptionId,
      atCycleEnd,
      error: err?.message,
    });
    return { success: false, error: err?.message };
  }
}

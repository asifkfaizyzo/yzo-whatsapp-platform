// backend/src/lib/fulfillment/fulfillment.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import logger from "../../config/logger.js";
import { HttpError } from "../utils/http.error.js";
import {
  lockTenant,
  lockSubscription,
  activatePlanAccess,
  cancelPlanMandateForAssignment,
  startTrialAccess,
  queueMandateCancels,
  setPlanAutopay,
  setAddOnAutopay,
  setAddOnStatus,
  applyPaymentStatus,
  canonicalEmail,
  AUTOPAY,
  SUBSCRIPTION,
  PAYMENT_STATUS,
  ADDON_STATUS,
  PLAN_SOURCE,
} from "../access/index.js";
import { computeTaxPaise, getGSTConfig } from "../billing.js";
import {
  addCycleDuration,
  addDays,
  computeActivationPeriod,
  isPriceIncrease,
  extractAddOnUnits,
  getPlanPriceForCycle,
} from "../billingPeriod.js";
import {
  buildInvoiceSnapshot,
  generateInvoiceNumber,
  generateInvoicePDF,
  getInvoiceSettings,
} from "../invoice.js";
import { getEntitlementMeta } from "../entitlements/registry.js";
import { grantCredits } from "../entitlements/usage.service.js";
import { kickCancelWorker } from "../razorpayCancel.service.js";
import { logTenantAudit } from "../../modules/audit/tenant.audit.js";
import { createSuperAdminNotification } from "../../modules/superadmin-notifications/superadminNotification.service.js";
import {
  sendInvoiceEmail,
  sendAddonPurchasedEmail,
} from "../../modules/email/index.js";


const PLAN_CYCLES = ["MONTHLY", "QUARTERLY", "ANNUAL"];
const PRE_CAPTURE = [
  PAYMENT_STATUS.CREATED,
  PAYMENT_STATUS.PENDING,
  PAYMENT_STATUS.AUTHORIZED,
];
// A Razorpay mandate still exists in any of these states.
const LIVE_AUTOPAY = [
  AUTOPAY.PENDING,
  AUTOPAY.ENABLED,
  AUTOPAY.PAUSED,
  AUTOPAY.FAILED,
];
const MAX_GRANT = 100_000_000; // mirrors usage.service.js grantCredits
// Clears a staged (admin-assigned, pay-online) plan. Written inside the payment transaction.
const CLEAR_PENDING = {
  pendingPlanId: null,
  pendingBillingCycle: null,
  pendingPlanAssignedAt: null,
  pendingPlanAssignedBy: null,
};
const TX_OPTIONS = { maxWait: 5000, timeout: 20000 };


const compact = (obj) =>
  Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined && v !== null),
  );


/**
 * Returns a human-readable problem if this top-up could not be granted, otherwise null.
 * Checked when the intent is created (so checkout is refused) and again at fulfillment
 * (so a config edited after checkout never throws once money has moved).
 */
export function topUpProblem(addOn, quantity = 1) {
  const meta = getEntitlementMeta(addOn?.entitlementKey);
  if (!meta || meta.usage !== "METERED" || meta.type !== "INT") {
    return `entitlement "${addOn?.entitlementKey}" is not a metered numeric entitlement`;
  }
  const credits = extractAddOnUnits(addOn) * quantity;
  if (!Number.isInteger(credits) || credits < 1 || credits > MAX_GRANT) {
    return `credit amount ${credits} is not an integer between 1 and ${MAX_GRANT}`;
  }
  return null;
}


/**
 * Creates and persists a SubscriptionIntent before opening Razorpay checkout.
 * expectedAmount is always the GST-inclusive price of ONE charge. For a card-required
 * trial it is the price charged after the trial, because that is what the mandate bills.
 */
export async function createSubscriptionIntent({
  tenantId,
  purchaseType = "PLAN",
  planId = null,
  addOnId = null,
  billingCycle = "MONTHLY",
  quantity = 1,
  isTrial = false,
  tx = prisma,
}) {
  const qty = Math.max(1, Math.floor(Number(quantity)) || 1);
  const gstConfig = await getGSTConfig(tx);

  let baseAmountPaise = 0;
  let planOrAddOnName = "Subscription";
  let intentType = purchaseType;

  if (purchaseType === "PLAN") {
    if (!PLAN_CYCLES.includes(billingCycle)) {
      throw new HttpError(400, "Invalid billing cycle", "INVALID_BILLING_CYCLE");
    }
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");
    baseAmountPaise = getPlanPriceForCycle(plan, billingCycle);
    planOrAddOnName = plan.name;
  } else {
    const addOn = await tx.planAddOn.findUnique({ where: { id: addOnId } });
    if (!addOn || !addOn.isActive) {
      throw new HttpError(404, "Add-on not found", "ADDON_NOT_FOUND");
    }
    baseAmountPaise = Number(addOn.price || 0) * qty;
    planOrAddOnName = addOn.name;

    if (addOn.type === "ONE_TIME_TOPUP") {
      intentType = "TOPUP";
      const problem = topUpProblem(addOn, qty);
      if (problem) {
        logger.error("Top-up add-on is misconfigured", { addOnId, problem });
        throw new HttpError(
          400,
          "This top-up cannot be purchased right now",
          "ADDON_MISCONFIGURED",
        );
      }
    } else {
      intentType = "ADDON";
    }
  }

  const tax = computeTaxPaise(baseAmountPaise, gstConfig);
  const trial = Boolean(isTrial) && purchaseType === "PLAN";

  const intent = await tx.subscriptionIntent.create({
    data: {
      tenantId,
      purchaseType: intentType,
      planId: intentType === "PLAN" ? planId : null,
      addOnId: intentType === "PLAN" ? null : addOnId,
      billingCycle,
      quantity: qty,
      expectedAmount: tax.totalAmount,
      isTrial: trial,
      status: "PENDING",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  return { intent, tax, planOrAddOnName };
}


// ─────────────────────────────────────────────────────────────────────────────
// Internal helpers (all run inside the caller's transaction)
// ─────────────────────────────────────────────────────────────────────────────


// Splits a GST-inclusive total (what Razorpay actually charged) into base + GST.
function splitPaidTotal(totalPaise, gstConfig, existing) {
  const reverse = computeTaxPaise(totalPaise, {
    ...gstConfig,
    pricingType: "INCLUSIVE",
  });
  // Keep the exact breakdown computed at checkout when the totals agree (no 1-paisa drift).
  if (existing && existing.totalAmount === totalPaise) {
    return {
      ...reverse,
      baseAmount: existing.baseAmount,
      gstAmount: existing.gstAmount,
      totalAmount: existing.totalAmount,
      gstPercent: existing.gstPercent,
    };
  }
  return reverse;
}


// Payment.status is written only through applyPaymentStatus.
async function writeCapturedPayment(tx, { existing, fields, statusData }) {
  const row = existing
    ? await tx.payment.update({ where: { id: existing.id }, data: compact(fields) })
    : await tx.payment.create({
        data: { ...compact(fields), status: PAYMENT_STATUS.CREATED },
      });

  const res = await applyPaymentStatus(tx, row.id, PAYMENT_STATUS.CAPTURED, {
    strict: true,
    data: compact(statusData),
  });
  return res.payment ?? row;
}


// Binds a freshly paid mandate to the tenant's plan. A different live mandate is cancelled (P11).
async function bindPlanMandate(tx, tenantId, mandateId, paymentMethod) {
  if (!mandateId) return [];
  const cur = await tx.tenantSubscription.findUnique({
    where: { tenantId },
    select: { razorpaySubscriptionId: true, autopayStatus: true },
  });
  if (cur?.razorpaySubscriptionId === mandateId) return []; // already bound; webhook owns the status

  let queued = [];
  if (cur?.razorpaySubscriptionId && LIVE_AUTOPAY.includes(cur.autopayStatus)) {
    queued = await queueMandateCancels(tx, tenantId, {
      scope: "PLAN",
      atCycleEnd: false,
      reason: "PLAN_MANDATE_REPLACED",
    });
    // Mirrors the cancel we just queued, so the new mandate can start from PENDING.
    await setPlanAutopay(tx, tenantId, AUTOPAY.CANCELLED, { via: "WEBHOOK", strict: false });
  }

  const bound = await setPlanAutopay(tx, tenantId, AUTOPAY.PENDING, {
    via: "SYSTEM",
    strict: false,
    extra: { razorpaySubscriptionId: mandateId, autopayMethod: paymentMethod },
  });
  if (!bound.applied) {
    logger.error("Could not bind plan mandate to tenant", {
      tenantId,
      mandateId,
      reason: bound.reason,
      from: bound.from,
    });
  }
  return queued;
}


async function bindAddOnMandate(tx, tenantId, tenantAddOn, mandateId) {
  if (!mandateId || tenantAddOn.razorpaySubscriptionId === mandateId) return false;

  let queued = false;
  const old = tenantAddOn.razorpaySubscriptionId;
  if (old && LIVE_AUTOPAY.includes(tenantAddOn.autopayStatus)) {
    await tx.razorpayCancelTask.upsert({
      where: { razorpaySubscriptionId: old },
      create: {
        tenantId,
        razorpaySubscriptionId: old,
        tenantAddOnId: tenantAddOn.id,
        atCycleEnd: false,
        reason: "ADDON_MANDATE_REPLACED",
      },
      update: {},
    });
    queued = true;
    await setAddOnAutopay(tx, tenantAddOn.id, AUTOPAY.CANCELLED, { via: "WEBHOOK", strict: false });
  }

  const bound = await setAddOnAutopay(tx, tenantAddOn.id, AUTOPAY.PENDING, {
    via: "SYSTEM",
    strict: false,
    extra: { razorpaySubscriptionId: mandateId },
  });
  if (!bound.applied) {
    logger.error("Could not bind add-on mandate", {
      tenantAddOnId: tenantAddOn.id,
      mandateId,
      reason: bound.reason,
      from: bound.from,
    });
  }
  return queued;
}


async function resolveProduct(tx, { tenant, intent, existing, razorpaySubscriptionId }) {
  const sub = tenant.subscription;

  if (intent) {
    return {
      purchaseType: intent.purchaseType,
      planId: intent.planId,
      addOnId: intent.addOnId,
      billingCycle: intent.billingCycle ?? sub?.billingCycle ?? "MONTHLY",
      quantity: Math.max(1, intent.quantity || 1),
      expectedAmount: intent.expectedAmount,
      isTrial: Boolean(intent.isTrial),
      renewal: Boolean(razorpaySubscriptionId) && intent.status === "FULFILLED",
    };
  }

  if (existing) {
    return {
      purchaseType: existing.purchaseType,
      planId: existing.planId,
      addOnId: existing.addOnId,
      billingCycle: existing.billingCycle ?? sub?.billingCycle ?? "MONTHLY",
      quantity: Math.max(1, existing.quantity || 1),
      expectedAmount: existing.totalAmount,
      isTrial: false,
      renewal: false,
    };
  }

  // No intent: a charge on a mandate we ourselves attached to this tenant.
  if (razorpaySubscriptionId) {
    if (sub?.razorpaySubscriptionId === razorpaySubscriptionId && sub.planId) {
      return {
        purchaseType: "PLAN",
        planId: sub.planId,
        addOnId: null,
        billingCycle: sub.billingCycle,
        quantity: 1,
        expectedAmount: null,
        isTrial: false,
        renewal: true,
      };
    }
    const holder = await tx.tenantAddOn.findUnique({ where: { razorpaySubscriptionId } });
    if (holder && holder.tenantId === tenant.id) {
      return {
        purchaseType: "ADDON",
        planId: null,
        addOnId: holder.addOnId,
        billingCycle: null,
        quantity: Math.max(1, holder.quantity || 1),
        expectedAmount: null,
        isTrial: false,
        renewal: true,
      };
    }
  }

  return null;
}


/**
 * Transactional, single fulfillment entrypoint for plans, add-ons, top-ups, trials and renewals.
 *
 * Returns { kind, alreadyHandled, blocked, payment, invoice, tenant, ... } where kind is
 *   FULFILLED : money recorded, access granted, invoice issued
 *   RECORDED  : money recorded and flagged for an admin; no access change, no invoice
 *   HANDLED   : replay of something already processed
 *   TRIAL     : card-trial mandate authorisation (no payment row, no invoice)
 *
 * Offline callers must create a SubscriptionIntent first and pass its id; without an intent
 * the payment is recorded and flagged NO_INTENT.
 */
export async function fulfillPayment({
  tenantId,
  intentId = null,
  razorpayPaymentId = null,
  razorpayOrderId = null,
  razorpaySubscriptionId = null,
  paymentMethod = null,
  amountPaise = null,
  currency = "INR",
  paidAt = new Date(),
  source = "ONLINE",
  offlineMethod = null,
  offlineReference = null,
  recordedBy = null,
  // Admin "Assign plan" with payment: { periodEnd: Date, graceDaysOverride?: number | null }.
  // Offline only. Activates as ADMIN_ASSIGNED on the admin's end date and stops the live plan mandate.
  assignment = null,
  meta = {},
}) {
  const now = new Date();
  const isOffline = source === "OFFLINE";
  const paymentSource = isOffline ? "OFFLINE" : razorpaySubscriptionId ? "AUTOPAY" : "ONLINE";

  if (assignment) {
    const end = assignment.periodEnd;
    if (!isOffline) {
      throw new HttpError(400, "A plan assignment can only be recorded with an offline payment", "INVALID_ASSIGNMENT");
    }
    if (!(end instanceof Date) || Number.isNaN(end.getTime())) {
      throw new HttpError(400, "A plan assignment with payment needs an end date", "INVALID_ASSIGNMENT");
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    // Lock first, read after, so activation periods are computed from current data.
    await lockTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    });
    if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
    const sub = tenant.subscription;

    // ── 1. Idempotency ──
    let existing = null;
    if (razorpayPaymentId) {
      existing = await tx.payment.findUnique({
        where: { razorpayPaymentId },
        include: { invoice: true },
      });
      if (existing && existing.tenantId !== tenantId) {
        throw new HttpError(409, "This payment belongs to another account", "PAYMENT_TENANT_MISMATCH");
      }
    }
    // The CREATED row written at checkout has no payment id yet: adopt it.
    if (!existing && razorpayOrderId) {
      existing = await tx.payment.findFirst({
        where: {
          tenantId,
          razorpayOrderId,
          razorpayPaymentId: null,
          status: { in: PRE_CAPTURE },
        },
        include: { invoice: true },
        orderBy: { createdAt: "asc" },
      });
    }
    if (!existing && intentId && !razorpaySubscriptionId) {
      existing = await tx.payment.findFirst({
        where: {
          tenantId,
          intentId,
          razorpayPaymentId: null,
          status: { in: PRE_CAPTURE },
        },
        include: { invoice: true },
        orderBy: { createdAt: "asc" },
      });
    }

    if (existing && !PRE_CAPTURE.includes(existing.status)) {
      if (
        existing.status === PAYMENT_STATUS.FAILED ||
        existing.status === PAYMENT_STATUS.CANCELLED
      ) {
        logger.error("Captured payment arrived for a row already marked failed or cancelled", {
          tenantId,
          paymentId: existing.id,
          razorpayPaymentId,
          status: existing.status,
        });
      }
      return {
        kind: "HANDLED",
        alreadyHandled: true,
        blocked: !existing.invoice && Boolean(existing.flag),
        payment: existing,
        invoice: existing.invoice ?? null,
        tenant,
      };
    }

    // ── 2. Intent ──
    let intent = null;
    if (intentId) {
      intent = await tx.subscriptionIntent.findUnique({ where: { id: intentId } });
    }
    if (!intent && razorpaySubscriptionId) {
      intent = await tx.subscriptionIntent.findUnique({ where: { razorpaySubscriptionId } });
    }
    if (!intent && razorpayOrderId) {
      const linked = await tx.payment.findFirst({
        where: { tenantId, razorpayOrderId, intentId: { not: null } },
        select: { intentId: true },
      });
      if (linked?.intentId) {
        intent = await tx.subscriptionIntent.findUnique({ where: { id: linked.intentId } });
      }
    }
    if (!intent && existing?.intentId) {
      intent = await tx.subscriptionIntent.findUnique({ where: { id: existing.intentId } });
    }
    if (intent && intent.tenantId !== tenantId) {
      logger.warn("Ignoring intent that belongs to another tenant", { tenantId, intentId: intent.id });
      intent = null;
    }

    const product = await resolveProduct(tx, { tenant, intent, existing, razorpaySubscriptionId });
    const gstConfig = await getGSTConfig(tx);

    // ── Record-only path: money is stored and flagged, nothing is activated ──
    const record = async (flag, note) => {
      const amount = Number.isInteger(amountPaise)
        ? amountPaise
        : Number.isInteger(existing?.totalAmount)
          ? existing.totalAmount
          : 0;
      const tax = splitPaidTotal(amount, gstConfig, existing);

      const payment = await writeCapturedPayment(tx, {
        existing,
        fields: {
          tenantId,
          purchaseType: product?.purchaseType || existing?.purchaseType || "PLAN",
          planId: product?.planId || existing?.planId,
          planName:
            existing?.planName || sub?.currentPlan || "Unmatched payment",
          addOnId: product?.addOnId || existing?.addOnId,
          billingCycle: product?.billingCycle || existing?.billingCycle,
          quantity: product?.quantity || existing?.quantity || 1,
          source: paymentSource,
          paymentMethod,
          intentId: intent?.id || existing?.intentId,
          razorpayOrderId,
          razorpaySubscriptionId,
          offlineMethod,
          offlineReference,
          recordedBy,
          baseAmount: tax.baseAmount,
          gstPercent: tax.gstPercent,
          gstAmount: tax.gstAmount,
          totalAmount: tax.totalAmount,
          currency,
          flag,
          flagNote: note,
        },
        statusData: { paymentMethod, razorpayPaymentId, paidAt },
      });

      logger.warn("Payment recorded without activation", {
        tenantId,
        paymentId: payment.id,
        flag,
        note,
      });

      return {
        kind: "RECORDED",
        alreadyHandled: false,
        blocked: true,
        flag,
        flagNote: note,
        payment,
        invoice: null,
        tenant,
      };
    };

    // ── 3. Account guards ──
    if (tenant.accountStatus === "BLOCKED" || tenant.accountStatus === "DELETED") {
      return record("CHARGE_AFTER_BLOCK", `Received charge while the account was ${tenant.accountStatus}`);
    }
    if (tenant.onboardingStatus === "PENDING") {
      return record("NO_INTENT", "Payment received before the tenant finished signup");
    }
    if (!product) {
      return record("NO_INTENT", "No matching checkout was found for this payment");
    }

    // A second, different payment for a checkout that already completed.
    if (intent && intent.status === "FULFILLED" && !razorpaySubscriptionId && !product.renewal) {
      return record("NO_INTENT", "Duplicate payment for an already fulfilled checkout");
    }

    // ── 4. Load the product and validate it ──
    let purchaseType = product.purchaseType;
    let planRecord = null;
    let addOnRecord = null;
    let holderAddOn = null;
    let flag = null;
    let flagNote = null;

    if (assignment && product.purchaseType !== "PLAN") {
      return record("NO_INTENT", "A plan assignment was attached to a purchase that is not a plan");
    }

    if (purchaseType === "PLAN") {
      planRecord = product.planId
        ? await tx.subscriptionPlan.findUnique({ where: { id: product.planId } })
        : null;
      if (!planRecord) return record("NO_INTENT", "The purchased plan no longer exists");

      if (!assignment && planRecord.status === "ARCHIVED") {
        flag = "PLAN_ARCHIVED";
        flagNote = `Plan "${planRecord.name}" was ${planRecord.status} after checkout started; fulfilled as paid`;
      }


      // A CUSTOM plan is paid for only when it is staged for this tenant or is their current plan.
      // If the admin cleared the stage after checkout started, the money has moved, so fulfil it
      // as paid and flag it for review. `sub` was read after the row lock, so this is current.
      if (
        !assignment &&
        planRecord.planType === "CUSTOM" &&
        sub?.pendingPlanId !== planRecord.id &&
        sub?.planId !== planRecord.id
      ) {
        const note = `Custom plan "${planRecord.name}" was paid for but is not staged for this tenant (the assignment was cleared after checkout started); fulfilled as paid`;
        flag = flag ?? "ASSIGNMENT_CLEARED";
        flagNote = flagNote ? `${flagNote}. ${note}` : note;
      }

      if (product.renewal) {
        if (sub?.razorpaySubscriptionId !== razorpaySubscriptionId) {
          return record("NO_INTENT", "Charge from a mandate that is no longer attached to this tenant");
        }
        if (sub.subscriptionStatus === SUBSCRIPTION.BLOCKED) {
          return record("CHARGE_AFTER_BLOCK", "Recurring charge arrived while the subscription was blocked");
        }
      }
    } else {
      addOnRecord = product.addOnId
        ? await tx.planAddOn.findUnique({ where: { id: product.addOnId } })
        : null;
      if (!addOnRecord) return record("NO_INTENT", "The purchased add-on no longer exists");

      if (addOnRecord.type === "ONE_TIME_TOPUP") {
        purchaseType = "TOPUP";
        const problem = topUpProblem(addOnRecord, product.quantity);
        if (problem) return record("NO_INTENT", `Top-up could not be delivered: ${problem}`);
      } else {
        purchaseType = "ADDON";
        if (!PLAN_CYCLES.includes(addOnRecord.billingCycle)) {
          return record("NO_INTENT", "Add-on has no valid billing cycle, so it could not be delivered");
        }
        if (razorpaySubscriptionId) {
          holderAddOn = await tx.tenantAddOn.findUnique({ where: { razorpaySubscriptionId } });
        }
        if (product.renewal && (!holderAddOn || holderAddOn.addOnId !== addOnRecord.id)) {
          return record("NO_INTENT", "Charge from an add-on mandate that is no longer attached to this tenant");
        }
      }
    }

    // ── 5. Card-trial authorisation: the mandate is set up, nothing is charged yet ──
    const isTrialAuth =
      purchaseType === "PLAN" &&
      product.isTrial &&
      !isOffline &&
      !(Number.isInteger(amountPaise) && amountPaise === product.expectedAmount);

    if (isTrialAuth) {
      if (!intent || intent.status !== "PENDING") {
        return { kind: "TRIAL", alreadyHandled: true, blocked: false, trialStarted: false, payment: null, invoice: null, tenant };
      }

      const storedStatus = sub?.subscriptionStatus ?? SUBSCRIPTION.NONE;
      const email = canonicalEmail(tenant.email);
      const registry = await tx.trialEmailRegistry.findUnique({ where: { email } });
      const eligible =
        (storedStatus === SUBSCRIPTION.NONE || storedStatus === SUBSCRIPTION.EXPIRED) && !registry;

      if (!eligible) {
        await tx.subscriptionIntent.update({ where: { id: intent.id }, data: { status: "CANCELLED" } });
        logger.warn("Card trial skipped: tenant not eligible", { tenantId, storedStatus, trialUsed: Boolean(registry) });
        return {
          kind: "TRIAL",
          alreadyHandled: false,
          blocked: false,
          trialStarted: false,
          cancelQueued: false,
          payment: null,
          invoice: null,
          tenant,
          reason: registry ? "TRIAL_ALREADY_USED" : "NOT_ELIGIBLE",
        };
      }

      const trialDays = planRecord.trialDays || 14;
      const trialCycle = PLAN_CYCLES.includes(product.billingCycle) ? product.billingCycle : "MONTHLY";
      const trialEnd = addDays(now, trialDays);

      await tx.trialEmailRegistry.createMany({
        data: [{ email, usedAt: now }],
        skipDuplicates: true,
      });
      await startTrialAccess(
        tx,
        tenantId,
        {
          planId: planRecord.id,
          planName: planRecord.name,
          billingCycle: trialCycle,
          periodStart: now,
          periodEnd: trialEnd,
        },
        now,
      );

      const mandateId = razorpaySubscriptionId || intent.razorpaySubscriptionId;
      const queued = await bindPlanMandate(tx, tenantId, mandateId, paymentMethod);

      await tx.subscriptionIntent.update({
        where: { id: intent.id },
        data: { status: "FULFILLED", fulfilledAt: now },
      });

      return {
        kind: "TRIAL",
        alreadyHandled: false,
        blocked: false,
        trialStarted: true,
        cancelQueued: queued.length > 0,
        payment: null,
        invoice: null,
        tenant,
        planRecord,
        trialDays,
        trialEnd,
      };
    }

    // ── 5b. Plan payments the subscription cannot absorb: stored and flagged, nothing activated ──
    if (purchaseType === "PLAN") {
      if (sub?.subscriptionStatus === SUBSCRIPTION.BLOCKED) {
        return record(
          "CHARGE_AFTER_BLOCK",
          product.renewal
            ? "Recurring charge arrived while the subscription was blocked"
            : "Plan payment arrived while the subscription was blocked",
        );
      }
      // The mandate belongs to a plan the tenant is no longer on. Without this guard the charge
      // would resolve to the old plan and silently switch the tenant back to it.
      if (product.renewal && sub?.planId && sub.planId !== planRecord.id) {
        return record(
          "MANDATE_MISMATCH",
          `Recurring charge for "${planRecord.name}" but the tenant is now on a different plan; that mandate should have been cancelled`,
        );
      }
    }


    // ── 6. Amount ──
    const expected = product.expectedAmount;
    const paid = Number.isInteger(amountPaise)
      ? amountPaise
      : Number.isInteger(expected) && expected > 0
        ? expected
        : null;

    if (paid == null || paid <= 0) {
      return record("AMOUNT_MISMATCH", "No payable amount could be determined");
    }
    if (
      !isOffline &&
      Number.isInteger(amountPaise) &&
      Number.isInteger(expected) &&
      expected > 0 &&
      amountPaise !== expected
    ) {
      return record("AMOUNT_MISMATCH", `Paid ${amountPaise} paise but ${expected} paise was expected`);
    }

    const tax = splitPaidTotal(paid, gstConfig, existing);

    // ── 7. Entitlement / lifecycle changes ──
    const queuedCancels = [];
    let cancelQueued = false;
    let periodStart = now;
    let periodEnd = now;
    let invoiceCycle = product.billingCycle;
    let productName;
    let updatedAddOn = null;
    let creditResult = null;
    let wasRenewal = false;
    let planCycle = null;
    let graceDaysDeducted = 0;
    let graceDaysForgiven = 0;
    let forgivenGraceDebtDays = 0;
    let pendingCleared = false;

    // Payment row first (CREATED -> CAPTURED through the writer).
    if (purchaseType === "PLAN") {
      planCycle = PLAN_CYCLES.includes(product.billingCycle)
        ? product.billingCycle
        : PLAN_CYCLES.includes(sub?.billingCycle)
          ? sub.billingCycle
          : "MONTHLY";
      invoiceCycle = planCycle;
      productName = planRecord.name;
    } else if (purchaseType === "TOPUP") {
      invoiceCycle = "ONE_TIME";
      productName = addOnRecord.name;
    } else {
      invoiceCycle = addOnRecord.billingCycle;
      productName = addOnRecord.name;
    }

    const payment = await writeCapturedPayment(tx, {
      existing,
      fields: {
        tenantId,
        purchaseType,
        planId: planRecord?.id,
        planName: productName,
        addOnId: addOnRecord?.id,
        billingCycle: invoiceCycle,
        quantity: product.quantity,
        source: paymentSource,
        paymentMethod,
        intentId: intent?.id || existing?.intentId,
        razorpayOrderId,
        razorpaySubscriptionId,
        offlineMethod,
        offlineReference,
        recordedBy,
        baseAmount: tax.baseAmount,
        gstPercent: tax.gstPercent,
        gstAmount: tax.gstAmount,
        totalAmount: tax.totalAmount,
        currency,
        flag,
        flagNote,
      },
      statusData: { paymentMethod, razorpayPaymentId, paidAt },
    });

    if (purchaseType === "PLAN") {
      // §3.4: inside grace, a price increase forgives the overdue days; otherwise they are deducted.
      let isUpgrade = false;
      if (!assignment && sub?.planId && sub.planPeriodEnd && new Date(sub.planPeriodEnd) <= now) {
        const oldPlan = await tx.subscriptionPlan.findUnique({ where: { id: sub.planId } });
        isUpgrade = isPriceIncrease(oldPlan, sub.billingCycle, planRecord, planCycle);
      }
      const period = assignment
        ? { periodStart: now, periodEnd: assignment.periodEnd }
        : computeActivationPeriod(sub, planCycle, now, { isUpgrade });
      periodStart = period.periodStart;
      periodEnd = period.periodEnd;
      graceDaysDeducted = period.graceDaysDeducted ?? 0;
      graceDaysForgiven = period.graceDaysForgiven ?? 0;

      // Admin assignment: the live plan mandate must stop before the new plan starts,
      // otherwise it would keep charging the old plan.
      if (assignment) {
        const stopped = await cancelPlanMandateForAssignment(tx, tenantId);
        queuedCancels.push(...stopped.cancels);
        cancelQueued = stopped.cancels.length > 0;
      }

      const activation = await activatePlanAccess(
        tx,
        tenantId,
        {
          planId: planRecord.id,
          planName: planRecord.name,
          billingCycle: planCycle,
          periodStart,
          periodEnd,
          planSource: assignment ? PLAN_SOURCE.ADMIN_ASSIGNED : PLAN_SOURCE.PURCHASE,
          graceDaysOverride: assignment?.graceDaysOverride, // undefined keeps the tenant's current override
          moneyReceived: true,
        },
        now,
      );
      wasRenewal = Boolean(activation.wasRenewal);


      // Staged-plan housekeeping, atomic with the payment and the activation.
      if (assignment) {
        // The admin chose the end date, so any grace debt is forgiven.
        const cleared = await tx.tenantSubscription.updateMany({
          where: { tenantId, graceDebtDays: { gt: 0 } },
          data: { graceDebtDays: 0, graceDebtPlanPrice: null },
        });
        if (cleared.count > 0) forgivenGraceDebtDays = sub?.graceDebtDays ?? 0;
      }
      // An admin assignment supersedes any staged plan. A normal purchase clears it only
      // when the plan paid for is the staged one; paying for a different plan keeps it.
      if (assignment || (sub?.pendingPlanId && sub.pendingPlanId === planRecord.id)) {
        const cleared = await tx.tenantSubscription.updateMany({
          where: { tenantId, pendingPlanId: assignment ? { not: null } : planRecord.id },
          data: CLEAR_PENDING,
        });
        pendingCleared = cleared.count > 0;
      }

      if (razorpaySubscriptionId) {
        const queued = await bindPlanMandate(tx, tenantId, razorpaySubscriptionId, paymentMethod);
        queuedCancels.push(...queued);
        cancelQueued = queued.length > 0;
      }
    } else if (purchaseType === "TOPUP") {
      const credits = extractAddOnUnits(addOnRecord) * product.quantity;
      creditResult = await grantCredits(tenantId, addOnRecord.entitlementKey, credits, tx);
    } else {
      // Recurring add-on: stack on the running end date, otherwise start now.
      let row =
        holderAddOn ||
        (await tx.tenantAddOn.findFirst({
          where: {
            tenantId,
            addOnId: addOnRecord.id,
            status: { in: [ADDON_STATUS.ACTIVE, ADDON_STATUS.EXPIRED] },
          },
          orderBy: { createdAt: "desc" },
        }));

      const runsUntil =
        row && row.status === ADDON_STATUS.ACTIVE && row.expiresAt && row.expiresAt > now
          ? row.expiresAt
          : now;
      periodStart = runsUntil;
      periodEnd = addCycleDuration(runsUntil, addOnRecord.billingCycle);

      if (row) {
        await setAddOnStatus(tx, row.id, ADDON_STATUS.ACTIVE, { expiresAt: periodEnd, strict: true }, now);
        row = await tx.tenantAddOn.update({
          where: { id: row.id },
          data: { quantity: product.quantity },
        });
      } else {
        row = await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOnRecord.id,
            quantity: product.quantity,
            status: ADDON_STATUS.ACTIVE,
            source: "PURCHASE",
            startsAt: now,
            expiresAt: periodEnd,
          },
        });
      }

      if (razorpaySubscriptionId) {
        cancelQueued = await bindAddOnMandate(tx, tenantId, row, razorpaySubscriptionId);
      }
      updatedAddOn = row;
    }

    // ── 8. Invoice, rendered later from this snapshot only ──
    const invoiceSettings = await getInvoiceSettings(tx);
    const invoiceNumber = generateInvoiceNumber(now);
    const snapshot = buildInvoiceSnapshot({ tenant, settings: invoiceSettings, taxBreakdown: tax });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        purchaseType,
        planName: productName,
        addOnId: addOnRecord?.id || null,
        billingCycle: invoiceCycle,
        paymentId: payment.id,
        amount: tax.totalAmount,
        baseAmount: tax.baseAmount,
        gstEnabled: tax.gstEnabled,
        gstPercent: tax.gstPercent,
        gstAmount: tax.gstAmount,
        currency,
        status: "paid",
        billingPeriodStart: periodStart,
        billingPeriodEnd: periodEnd,
        offlineReference,
        pdfUrl: `/uploads/invoices/${invoiceNumber}.pdf`,
        ...snapshot,
      },
    });

    // ── 9. Intent ──
    if (intent && intent.status !== "FULFILLED") {
      await tx.subscriptionIntent.update({
        where: { id: intent.id },
        data: { status: "FULFILLED", fulfilledAt: now },
      });
    }

    return {
      kind: "FULFILLED",
      alreadyHandled: false,
      blocked: false,
      payment,
      invoice,
      tenant,
      planRecord,
      addOnRecord,
      updatedAddOn,
      creditResult,
      purchaseType,
      productName,
      quantity: product.quantity,
      wasRenewal,
      graceDaysDeducted,
      graceDaysForgiven,
      forgivenGraceDebtDays,
      pendingCleared,
      flag,
      cancelQueued,
    };
  }, TX_OPTIONS);

  // ── Post-commit: nothing below can undo or fail the payment ──
  if (result.cancelQueued) {
    try {
      kickCancelWorker();
    } catch (err) {
      logger.warn("Could not kick cancel worker", { error: err?.message });
    }
  }

  if (result.kind === "HANDLED") return result;

  const { tenant } = result;
  const tenantLabel = tenant.tenantName || tenant.email;
  const actor = {
    actorType: meta.actorType || "SYSTEM",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || "Payment Processor",
    actorEmail: meta.actorEmail || null,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
  };

  if (result.kind === "TRIAL") {
    if (result.trialStarted) {
      try {
        await logTenantAudit({
          tenantId,
          ...actor,
          action: "TRIAL_STARTED",
          module: "BILLING",
          targetId: result.planRecord.id,
          targetRef: result.planRecord.name,
          details: {
            planName: result.planRecord.name,
            trialDays: result.trialDays,
            periodEnd: result.trialEnd,
            cardRequired: true,
            razorpaySubscriptionId,
          },
        });
        await createSuperAdminNotification({
          type: "trial_started",
          title: "Free Trial Started",
          message: `${tenantLabel} started a ${result.trialDays}-day card trial for ${result.planRecord.name}.`,
          tenantId,
          metadata: { planId: result.planRecord.id, planName: result.planRecord.name },
        });
      } catch (err) {
        logger.warn("Non-fatal audit / notification error after trial start", { error: err?.message });
      }
    }
    return result;
  }

  if (result.kind === "RECORDED") {
    try {
      await logTenantAudit({
        tenantId,
        ...actor,
        action: "PAYMENT_SUCCESS",
        module: "BILLING",
        targetId: result.payment.id,
        targetRef: razorpayPaymentId || result.payment.id,
        details: {
          flag: result.flag,
          flagNote: result.flagNote,
          amount: result.payment.totalAmount,
          razorpayPaymentId,
          razorpayOrderId,
          razorpaySubscriptionId,
        },
      });
      await createSuperAdminNotification({
        type: "payment_received",
        title: "Payment needs review",
        message: `${tenantLabel}: Rs ${(result.payment.totalAmount / 100).toFixed(2)} was received but not applied (${result.flag}). ${result.flagNote}`,
        tenantId,
        metadata: { paymentId: result.payment.id, flag: result.flag },
      });
    } catch (err) {
      logger.warn("Non-fatal audit / notification error for flagged payment", { error: err?.message });
    }
    return result;
  }

  // FULFILLED
  const { invoice, productName, purchaseType, quantity, payment } = result;

  try {
    const { filePath } = await generateInvoicePDF(invoice);

    if (tenant.email) {
      if (purchaseType === "ADDON" || purchaseType === "TOPUP") {
        await sendAddonPurchasedEmail(tenant.email, {
          tenantName: tenantLabel,
          addOnName: productName,
          quantity,
          amount: invoice.amount / 100,
          invoiceNumber: invoice.invoiceNumber,
          pdfPath: filePath,
        });
      } else {
        await sendInvoiceEmail(tenant.email, {
          tenantName: tenantLabel,
          invoiceNumber: invoice.invoiceNumber,
          amount: invoice.amount / 100,
          planName: productName,
          pdfPath: filePath,
        });
      }
    }
  } catch (pdfErr) {
    logger.error("Non-fatal PDF / email error during fulfillment", {
      invoiceId: invoice.id,
      error: pdfErr?.message,
    });
  }

  try {
    await logTenantAudit({
      tenantId,
      ...actor,
      action:
        purchaseType === "ADDON"
          ? "ADDON_PURCHASED"
          : purchaseType === "TOPUP"
            ? "TOPUP_PURCHASED"
            : "PAYMENT_SUCCESS",
      module: "BILLING",
      targetId: payment.id,
      targetRef: invoice.invoiceNumber,
      details: {
        productName,
        purchaseType,
        quantity,
        amount: invoice.amount,
        renewal: result.wasRenewal,
        graceDaysDeducted: result.graceDaysDeducted ?? 0,
        graceDaysForgiven: result.graceDaysForgiven ?? 0,
        adminAssigned: Boolean(assignment),
        pendingCleared: result.pendingCleared ?? false,
        forgivenGraceDebtDays: result.forgivenGraceDebtDays ?? 0,
        flag: result.flag,
        razorpayPaymentId,
        razorpayOrderId,
        razorpaySubscriptionId,
      },
    });

    await createSuperAdminNotification({
      type: "payment_received",
      title: "Payment Received",
      message: `${tenantLabel} paid Rs ${(invoice.amount / 100).toFixed(2)} for ${productName}.`,
      tenantId,
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        paymentId: payment.id,
      },
    });
  } catch (auditErr) {
    logger.warn("Non-fatal audit / notification error in fulfillment", {
      error: auditErr?.message,
    });
  }

  return result;
}
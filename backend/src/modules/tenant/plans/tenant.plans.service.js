// backend/src/modules/tenant/plans/tenant.plans.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import razorpay from "../../../config/razorpay.js";
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  startTrialAccess,
  effectiveSubscription,
  canonicalEmail,
  AUTOPAY,
  SUBSCRIPTION,
} from "../../../lib/access/index.js";
import { computeTaxPaise, getGSTConfig } from "../../../lib/billing.js";
import {
  assertPlanPurchasable,
  getOrCreateRazorpayPlanForSubscriptionPlan,
  verifyRazorpayHmac,
  addDays,
} from "../../../lib/billingPeriod.js";
import {
  createSubscriptionIntent,
  fulfillPayment,
} from "../../../lib/fulfillment/fulfillment.service.js";
import { logTenantAudit } from "../../audit/tenant.audit.js";
import { createSuperAdminNotification } from "../../superadmin-notifications/superadminNotification.service.js";

// Razorpay rejects orders below 1 rupee.
const MIN_CHARGE_PAISE = 100;

// Flags that mean the money was recorded but nothing was activated.
// PLAN_ARCHIVED and ASSIGNMENT_CLEARED are informational only: the plan is still activated.
const NON_ACTIVATING_FLAGS = new Set([
  "CHARGE_AFTER_BLOCK",
  "NO_INTENT",
  "AMOUNT_MISMATCH",
  "MANDATE_MISMATCH",
]);

/* ───────────────────────── helpers ───────────────────────── */

export function describeError(err) {
  return err?.error?.description || err?.message || String(err);
}

async function safely(label, fn) {
  try {
    await fn();
  } catch (err) {
    logger.error(`${label} failed`, { error: describeError(err) });
  }
}

function priceBlock(pricePaise, gstConfig) {
  if (pricePaise === null || pricePaise === undefined) return null;
  const tax = computeTaxPaise(Number(pricePaise), gstConfig);
  return {
    basePaise: tax.baseAmount,
    gstPaise: tax.gstAmount,
    totalPaise: tax.totalAmount,
    baseRupees: tax.baseAmount / 100,
    totalRupees: tax.totalAmount / 100,
  };
}

function formatPlanForDisplay(plan, gstConfig) {
  return {
    id: plan.id,
    name: plan.name,
    description: plan.description,
    planType: plan.planType,
    visibility: plan.visibility,
    badgeText: plan.badgeText,
    renewalOnly: false,
    lockedBillingCycle: null,
    sortOrder: plan.sortOrder,
    hasTrial: plan.hasTrial,
    trialDays: plan.trialDays,
    offerValidUntil: plan.offerValidUntil,
    entitlements: plan.entitlements,
    pricing: {
      monthly: priceBlock(plan.monthlyPrice ?? 0, gstConfig),
      quarterly: priceBlock(plan.quarterlyPrice, gstConfig),
      annual: priceBlock(plan.annualPrice, gstConfig),
      gstPercent: gstConfig.gstPercent,
      gstEnabled: gstConfig.gstEnabled,
      pricingType: gstConfig.pricingType,
    },
  };
}

/**
 * Loads tenant and plan for a purchase and runs the shared guards.
 * Plan and billing-cycle validity is checked again by createSubscriptionIntent.
 */
async function loadPurchaseContext(tenantId, planId, billingCycle, now) {
  const [tenant, plan] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    }),
    prisma.subscriptionPlan.findUnique({ where: { id: planId } }),
  ]);

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
  if (tenant.accountStatus !== "ACTIVE") {
    throw new HttpError(403, "Account is not active", "ACCOUNT_INACTIVE");
  }
  if (!plan) throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");

  // Signup must be finished before any purchase (mirrors evaluateAccess step 4).
  if (
    tenant.onboardingStatus === "PENDING" ||
    (tenant.onboardingStatus === "ONBOARDING" && (tenant.onboardingStep || 1) < 6)
  ) {
    throw new HttpError(
      403,
      "Complete your signup before choosing a plan.",
      "SETUP_REQUIRED",
    );
  }


  const sub = tenant.subscription;


  // A blocked subscription is lifted only by an admin. No purchase can clear it.
  if (sub?.subscriptionStatus === SUBSCRIPTION.BLOCKED) {
    throw new HttpError(
      403,
      "Account blocked. Please contact support.",
      "SUBSCRIPTION_BLOCKED",
    );
  }


  // A live mandate keeps charging the old plan after a new purchase and would
  // silently revert the tenant. The tenant must cancel AutoPay first.
  if ([AUTOPAY.ENABLED, AUTOPAY.PAUSED].includes(sub?.autopayStatus)) {
    throw new HttpError(
      409,
      "AutoPay is active on your account. Cancel AutoPay first (choose cancel now to stop it immediately; your access continues until your plan period ends), then buy the new plan.",
      "AUTOPAY_ACTIVE",
    );
  }


  // Only a subscriber who is still paying (active or in grace) may renew a
  // deprecated plan or a CUSTOM plan.
  const eff = effectiveSubscription(sub, now);
  const isPaying =
    sub?.subscriptionStatus === SUBSCRIPTION.ACTIVE &&
    eff.state !== SUBSCRIPTION.EXPIRED;

  assertPlanPurchasable(plan, billingCycle, {
    now,
    currentPlanId: isPaying ? sub.planId : null,
    currentBillingCycle: isPaying ? sub.billingCycle : null,
    pendingPlanId: sub?.pendingPlanId ?? null,
    pendingBillingCycle: sub?.pendingBillingCycle ?? null,
  });

  return { tenant, plan };
}

/**
 * Cancels a checkout intent that never reached the customer, so it is not
 * left PENDING forever. Never throws.
 */
export async function abandonIntent(intentId, err) {
  try {
    await prisma.subscriptionIntent.updateMany({
      where: { id: intentId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
  } catch (cleanupErr) {
    logger.error("Could not cancel abandoned plan intent", {
      intentId,
      error: describeError(cleanupErr),
    });
  }
  logger.warn("Plan checkout abandoned", {
    intentId,
    error: describeError(err),
  });
}

export async function fetchRazorpayPayment(paymentId) {
  try {
    return await razorpay.payments.fetch(paymentId);
  } catch (err) {
    logger.error("Could not fetch payment from Razorpay during verify", {
      paymentId,
      error: describeError(err),
    });
    throw new HttpError(
      502,
      "We could not confirm this payment with the payment provider yet. If money was deducted, it will be applied automatically. Please check again in a minute.",
      "PAYMENT_PROVIDER_ERROR",
    );
  }
}

/**
 * Returns true when the payment is captured, false when it is still settling
 * (the webhook will finish it), and throws when it can never succeed.
 */
export function assertPaymentCaptured(rzpPayment) {
  const status = rzpPayment?.status;

  if (status === "captured") return true;
  if (status === "authorized" || status === "created") return false;

  if (status === "failed") {
    throw new HttpError(
      400,
      "The payment failed. No money was taken.",
      "PAYMENT_FAILED",
    );
  }

  throw new HttpError(
    409,
    "This payment is not in a completed state.",
    "PAYMENT_NOT_CAPTURED",
  );
}

export function readRazorpayAmount(rzpPayment) {
  const amount = Number(rzpPayment?.amount);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new HttpError(
      502,
      "The payment provider returned an invalid amount for this payment.",
      "PAYMENT_PROVIDER_ERROR",
    );
  }
  return amount;
}

export function pendingResult() {
  return {
    success: true,
    pending: true,
    kind: null,
    activated: false,
    alreadyHandled: false,
    paymentId: null,
    invoiceNumber: null,
    flag: null,
  };
}

export async function summarizeFulfillment(fulfilled) {
  const payment = fulfilled.payment || null;
  const flag = fulfilled.flag ?? payment?.flag ?? null;

  let activated = false;
  if (fulfilled.kind === "FULFILLED") {
    activated = true;
  } else if (fulfilled.kind === "HANDLED") {
    activated =
      Boolean(payment) &&
      ["CAPTURED", "PARTIALLY_REFUNDED"].includes(payment.status) &&
      !NON_ACTIVATING_FLAGS.has(payment.flag);
  }

  let invoiceNumber = fulfilled.invoice?.invoiceNumber || null;
  if (!invoiceNumber && activated && payment?.id) {
    const invoice = await prisma.invoice.findUnique({
      where: { paymentId: payment.id },
      select: { invoiceNumber: true },
    });
    invoiceNumber = invoice?.invoiceNumber || null;
  }

  return {
    success: true,
    pending: false,
    kind: fulfilled.kind,
    activated,
    alreadyHandled: Boolean(fulfilled.alreadyHandled),
    paymentId: payment?.id || null,
    invoiceNumber,
    flag,
  };
}

/* ───────────────────────── catalog ───────────────────────── */

/**
 * Public catalog listing
 */
export async function listPublicPlansService() {
  const gstConfig = await getGSTConfig();
  const plans = await prisma.subscriptionPlan.findMany({
    where: {
      status: "ACTIVE",
      visibility: "PUBLIC",
      planType: { not: "CUSTOM" },
    },
    orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
  });

  return plans.map((p) => formatPlanForDisplay(p, gstConfig));
}

/**
 * Public single plan fetch. A PUBLIC or HIDDEN plan is reachable by its id (shareable link).
 * CUSTOM plans are never public: they answer 404 like a missing plan.
 */
export async function getPublicPlanByIdService(planId) {
  const gstConfig = await getGSTConfig();
  const plan = await prisma.subscriptionPlan.findUnique({
    where: { id: planId },
  });

  if (
    !plan ||
    plan.status !== "ACTIVE" ||
    plan.planType === "CUSTOM"
  ) {
    throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");
  }

  return formatPlanForDisplay(plan, gstConfig);
}

/**
 * The plan an admin staged for this tenant, or null.
 * Returned only while the staged plan is ACTIVE. The subscription must have been
 * loaded with `include: { pendingPlan: true }`, otherwise this returns null.
 */
export function formatPendingPlan(subscription) {
  const pending = subscription?.pendingPlan;
  if (!subscription?.pendingPlanId || !pending || pending.status !== "ACTIVE") {
    return null;
  }
  return {
    id: pending.id,
    name: pending.name,
    planType: pending.planType,
    billingCycle: subscription.pendingBillingCycle,
    assignedAt: subscription.pendingPlanAssignedAt,
  };
}


/**
 * Formats clean subscription summary for a tenant
 */
export function formatCurrentSubscriptionSummary(
  subscription,
  now = new Date(),
) {
  if (!subscription) {
    return {
      status: SUBSCRIPTION.NONE,
      inGrace: false,
      plan: null,
      periodStart: null,
      periodEnd: null,
      graceEndsAt: null,
      autopayStatus: AUTOPAY.NOT_APPLICABLE,
      hasMandate: false,
      graceDaysOverdue: 0,
      pendingPlan: null,
    };
  }

  const eff = effectiveSubscription(subscription, now);
  const hasMandate = Boolean(
    subscription.razorpaySubscriptionId &&
    [AUTOPAY.ENABLED, AUTOPAY.PENDING, AUTOPAY.PAUSED].includes(
      subscription.autopayStatus,
    ),
  );

  return {
    status: eff.state,
    inGrace: eff.inGrace,
    plan: subscription.plan
      ? {
          id: subscription.plan.id,
          name: subscription.plan.name,
          billingCycle: subscription.billingCycle,
          entitlements: subscription.plan.entitlements,
        }
      : null,
    planName: subscription.currentPlan || subscription.plan?.name || null,
    billingCycle: subscription.billingCycle,
    planSource: subscription.planSource,
    moneyReceived: subscription.moneyReceived,
    planActivatedAt: subscription.planActivatedAt,
    periodStart: subscription.planPeriodStart,
    periodEnd: subscription.planPeriodEnd,
    graceEndsAt: subscription.graceEndsAt,
    graceDaysOverdue:
      eff.inGrace && subscription.planPeriodEnd
        ? Math.max(
            0,
            Math.ceil(
              (now.getTime() - new Date(subscription.planPeriodEnd).getTime()) /
                86_400_000,
            ),
          )
        : 0,
    autopayStatus: subscription.autopayStatus,
    autopayMethod: subscription.autopayMethod,
    hasMandate,
    cancelRequestedAt: subscription.cancelRequestedAt,
    pendingPlan: formatPendingPlan(subscription),
  };
}

/**
 * Tenant plan picker catalog (including tenant-specific custom plans)
 */
export async function listTenantPlansService(tenantId) {
  const now = new Date();
  const [tenant, gstConfig] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        subscription: {
          include: { plan: true, pendingPlan: true },
        },
      },
    }),
    getGSTConfig(),
  ]);

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const normalized = canonicalEmail(tenant.email);
  const trialUsedRecord = await prisma.trialEmailRegistry.findUnique({
    where: { email: normalized },
  });

  const eff = effectiveSubscription(tenant.subscription, now);
  const canTrial =
    !trialUsedRecord &&
    (eff.state === SUBSCRIPTION.NONE || eff.state === SUBSCRIPTION.EXPIRED);

  const plans = await prisma.subscriptionPlan.findMany({
    where: {
      status: "ACTIVE",
      visibility: "PUBLIC",
      planType: { not: "CUSTOM" },
    },
    orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
  });

  const items = plans.map((p) => formatPlanForDisplay(p, gstConfig));
  const sub = tenant.subscription;
  const isPaying =
    sub?.subscriptionStatus === SUBSCRIPTION.ACTIVE &&
    eff.state !== SUBSCRIPTION.EXPIRED;
  const isListed = (id) => items.some((item) => item.id === id);


  // The plan an admin staged for this tenant is shown while it is ACTIVE, even when it
  // is CUSTOM or HIDDEN. For a CUSTOM plan the staged cycle is binding.
  const staged = sub?.pendingPlan;
  if (sub?.pendingPlanId && staged?.status === "ACTIVE" && !isListed(staged.id)) {
    items.push({
      ...formatPlanForDisplay(staged, gstConfig),
      lockedBillingCycle:
        staged.planType === "CUSTOM" ? sub.pendingBillingCycle : null,
    });
  }


  // A tenant still paying on a deprecated plan or a CUSTOM plan keeps seeing it, marked
  // renewal-only, so they can renew at their current price. New buyers never see it.
  // A CUSTOM renewal is locked to the cycle the subscription is on now.
  const currentPlan = sub?.plan;
  if (
    isPaying &&
    currentPlan &&
    (currentPlan.status === "INACTIVE" ||
      (currentPlan.planType === "CUSTOM" && currentPlan.status === "ACTIVE")) &&
    !isListed(currentPlan.id)
  ) {
    items.push({
      ...formatPlanForDisplay(currentPlan, gstConfig),
      renewalOnly: true,
      lockedBillingCycle:
        currentPlan.planType === "CUSTOM" ? sub.billingCycle : null,
    });
  }

  return {
    plans: items,
    currentSubscription: formatCurrentSubscriptionSummary(
      tenant.subscription,
      now,
    ),
    canTrial,
    taxConfig: {
      gstPercent: gstConfig.gstPercent,
      gstEnabled: gstConfig.gstEnabled,
      pricingType: gstConfig.pricingType,
    },
  };
}

/* ───────────────────────── trial (always cardless) ───────────────────────── */

/**
 * Starts a cardless trial. The tenant pays, with a card, only after the trial.
 */
export async function startTrialService(tenantId, { planId }, meta = {}) {
  const now = new Date();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
  if (tenant.accountStatus !== "ACTIVE") {
    throw new HttpError(403, "Account is not active", "ACCOUNT_INACTIVE");
  }

  // A trial is only for a tenant with no live subscription. Grace, blocked,
  // active and trialing all refuse it.
  const eff = effectiveSubscription(tenant.subscription, now);
  if (eff.state === SUBSCRIPTION.BLOCKED) {
    throw new HttpError(
      403,
      "Your subscription is blocked. Please contact support.",
      "SUBSCRIPTION_BLOCKED",
    );
  }
  if (eff.state !== SUBSCRIPTION.NONE && eff.state !== SUBSCRIPTION.EXPIRED) {
    throw new HttpError(
      400,
      "You already have an active, trialing or grace-period subscription",
      "ALREADY_SUBSCRIBED",
    );
  }

  const normalized = canonicalEmail(tenant.email);
  const existingTrial = await prisma.trialEmailRegistry.findUnique({
    where: { email: normalized },
  });
  if (existingTrial) {
    throw new HttpError(
      409,
      "A free trial has already been used for this email address.",
      "TRIAL_ALREADY_USED",
    );
  }

  const plan = await prisma.subscriptionPlan.findUnique({ where: { id: planId } });
  if (!plan || plan.status !== "ACTIVE" || !plan.hasTrial) {
    throw new HttpError(400, "This plan does not offer a free trial", "TRIAL_NOT_AVAILABLE");
  }
  // CUSTOM plans can never be trialled. Same answer as a plan without a trial.
  if (plan.planType === "CUSTOM") {
    throw new HttpError(400, "This plan does not offer a free trial", "TRIAL_NOT_AVAILABLE");
  }

  const trialDays = plan.trialDays || 14;
  const periodStart = now;
  const periodEnd = addDays(now, trialDays);

  await prisma.$transaction(async (tx) => {
    // createMany + skipDuplicates: a concurrent request for the same email
    // inserts nothing, which we turn into a clean 409 instead of a 500.
    const { count } = await tx.trialEmailRegistry.createMany({
      data: [{ email: normalized, usedAt: now }],
      skipDuplicates: true,
    });
    if (count === 0) {
      throw new HttpError(
        409,
        "A free trial has already been used for this email address.",
        "TRIAL_ALREADY_USED",
      );
    }

    await startTrialAccess(
      tx,
      tenantId,
      {
        planId: plan.id,
        planName: plan.name,
        billingCycle: "MONTHLY",
        periodStart,
        periodEnd,
      },
      now,
    );
  });

  const subscription = await prisma.tenantSubscription.findUnique({
    where: { tenantId },
    include: { plan: true, pendingPlan: true },
  });

  await safely("Trial audit log", () =>
    logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || tenant.tenantName || tenant.email,
      action: "TRIAL_STARTED",
      module: "BILLING",
      targetId: plan.id,
      targetRef: plan.name,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        planId: plan.id,
        planName: plan.name,
        trialDays,
        periodStart,
        periodEnd,
      },
    }),
  );

  await safely("Trial notification", () =>
    createSuperAdminNotification({
      type: "trial_started",
      title: "Free Trial Started",
      message: `${tenant.tenantName || tenant.email} started a ${trialDays}-day free trial for ${plan.name}.`,
      tenantId,
      metadata: { planId: plan.id, planName: plan.name },
    }),
  );

  return {
    success: true,
    subscription: formatCurrentSubscriptionSummary(subscription, now),
  };
}

/* ───────────────────────── one-time order ───────────────────────── */

/**
 * Creates a one-time Razorpay order for a prepaid plan purchase.
 * The server derives the price from the plan; the client sends only ids.
 */
export async function createPlanOrderService(
  tenantId,
  { planId, billingCycle = "MONTHLY" },
) {
  const now = new Date();
  const { tenant, plan } = await loadPurchaseContext(
    tenantId,
    planId,
    billingCycle,
    now,
  );

  const { intent, tax } = await createSubscriptionIntent({
    tenantId,
    purchaseType: "PLAN",
    planId: plan.id,
    billingCycle,
    quantity: 1,
    isTrial: false,
  });

  let order;
  try {
    if (tax.totalAmount < MIN_CHARGE_PAISE) {
      throw new HttpError(
        400,
        "Cannot create a payment order for an amount under 100 paise",
        "INVALID_AMOUNT",
      );
    }

    order = await razorpay.orders.create({
      amount: tax.totalAmount,
      currency: "INR",
      receipt: intent.id.slice(0, 40),
      notes: {
        intentId: intent.id,
        tenantId,
        planId: plan.id,
        billingCycle,
      },
    });

    // The order-to-intent link lives on the Payment row (Payment.intentId +
    // Payment.razorpayOrderId). SubscriptionIntent has no order column.
    await prisma.payment.create({
      data: {
        tenantId,
        purchaseType: "PLAN",
        planId: plan.id,
        planName: plan.name,
        billingCycle,
        quantity: 1,
        source: "ONLINE",
        status: "CREATED",
        intentId: intent.id,
        razorpayOrderId: order.id,
        baseAmount: tax.baseAmount,
        gstPercent: tax.gstPercent,
        gstAmount: tax.gstAmount,
        totalAmount: tax.totalAmount,
        currency: "INR",
      },
    });
  } catch (err) {
    await abandonIntent(intent.id, err);
    if (err instanceof HttpError) throw err;
    throw new HttpError(
      502,
      "Could not start the payment. Please try again.",
      "ORDER_CREATE_FAILED",
    );
  }

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    key: process.env.RAZORPAY_KEY_ID,
    plan: { id: plan.id, name: plan.name },
    billingCycle,
    tax: {
      baseAmount: tax.baseAmount,
      gstAmount: tax.gstAmount,
      totalAmount: tax.totalAmount,
      gstPercent: tax.gstPercent,
    },
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Verifies a one-time order and activates the plan.
 * The amount always comes from Razorpay, never from our own records.
 */
export async function verifyPlanOrderService(
  tenantId,
  { razorpay_order_id, razorpay_payment_id, razorpay_signature },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_order_id}|${razorpay_payment_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    // Deliberately no database write: marking the payment FAILED here would
    // let anyone fail their own order, and FAILED is terminal, so a later
    // real capture would be rejected.
    logger.warn("Plan order verify: invalid signature", {
      tenantId,
      orderId: razorpay_order_id,
    });
    throw new HttpError(
      400,
      "Payment verification failed — invalid signature.",
      "INVALID_SIGNATURE",
    );
  }

  // The order must be one we created for this tenant, for a plan.
  const paymentRow = await prisma.payment.findFirst({
    where: { razorpayOrderId: razorpay_order_id, tenantId },
    select: { id: true, intentId: true, purchaseType: true },
  });
  if (!paymentRow) {
    throw new HttpError(404, "Order not found", "ORDER_NOT_FOUND");
  }
  if (paymentRow.purchaseType !== "PLAN") {
    throw new HttpError(
      400,
      "This order is not a plan purchase",
      "WRONG_ORDER_TYPE",
    );
  }

  const rzpPayment = await fetchRazorpayPayment(razorpay_payment_id);

  if (rzpPayment?.order_id !== razorpay_order_id) {
    throw new HttpError(
      400,
      "This payment does not belong to the given order.",
      "PAYMENT_ORDER_MISMATCH",
    );
  }

  // Still settling: the order.paid webhook will complete it.
  if (!assertPaymentCaptured(rzpPayment)) return pendingResult();

  const fulfilled = await fulfillPayment({
    tenantId,
    intentId: paymentRow.intentId || null,
    razorpayPaymentId: razorpay_payment_id,
    razorpayOrderId: razorpay_order_id,
    paymentMethod: rzpPayment.method || null,
    amountPaise: readRazorpayAmount(rzpPayment),
    currency: rzpPayment.currency || "INR",
    source: "ONLINE",
    meta,
  });

  return summarizeFulfillment(fulfilled);
}

/* ───────────────────────── autopay mandate ───────────────────────── */

/**
 * Creates a Razorpay recurring subscription (autopay mandate) for a plan.
 */
export async function createPlanSubscriptionService(
  tenantId,
  { planId, billingCycle = "MONTHLY" },
) {
  const now = new Date();
  const { tenant, plan } = await loadPurchaseContext(
    tenantId,
    planId,
    billingCycle,
    now,
  );

  // Created before the intent so a provider failure here leaves nothing behind.
  const rzpPlanId = await getOrCreateRazorpayPlanForSubscriptionPlan(
    plan,
    billingCycle,
  );

  const { intent, tax } = await createSubscriptionIntent({
    tenantId,
    purchaseType: "PLAN",
    planId: plan.id,
    billingCycle,
    quantity: 1,
    isTrial: false,
  });

  const totalCount =
    billingCycle === "ANNUAL" ? 5 : billingCycle === "QUARTERLY" ? 20 : 60;

  let rzpSubscription;
  try {
    rzpSubscription = await razorpay.subscriptions.create({
      plan_id: rzpPlanId,
      total_count: totalCount,
      quantity: 1,
      customer_notify: 1,
      notes: {
        intentId: intent.id,
        tenantId,
        planId: plan.id,
        billingCycle,
      },
    });

    await prisma.subscriptionIntent.update({
      where: { id: intent.id },
      data: {
        razorpaySubscriptionId: rzpSubscription.id,
        razorpayPlanId: rzpPlanId,
      },
    });
  } catch (err) {
    await abandonIntent(intent.id, err);
    throw new HttpError(
      502,
      "Could not start the autopay setup. Please try again.",
      "SUBSCRIPTION_CREATE_FAILED",
    );
  }

  return {
    subscriptionId: rzpSubscription.id,
    key: process.env.RAZORPAY_KEY_ID,
    plan: { id: plan.id, name: plan.name },
    billingCycle,
    tax: {
      baseAmount: tax.baseAmount,
      gstAmount: tax.gstAmount,
      totalAmount: tax.totalAmount,
      gstPercent: tax.gstPercent,
    },
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Verifies the first autopay charge and activates the plan.
 */
export async function verifyPlanSubscriptionService(
  tenantId,
  { razorpay_payment_id, razorpay_subscription_id, razorpay_signature },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_payment_id}|${razorpay_subscription_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    logger.warn("Plan subscription verify: invalid signature", {
      tenantId,
      subscriptionId: razorpay_subscription_id,
    });
    throw new HttpError(
      400,
      "Subscription verification failed — invalid signature.",
      "INVALID_SIGNATURE",
    );
  }

  // The mandate must be one we created for this tenant, for a plan.
  const intent = await prisma.subscriptionIntent.findUnique({
    where: { razorpaySubscriptionId: razorpay_subscription_id },
  });
  if (!intent || intent.tenantId !== tenantId) {
    throw new HttpError(
      404,
      "Subscription checkout not found",
      "INTENT_NOT_FOUND",
    );
  }
  if (intent.purchaseType !== "PLAN") {
    throw new HttpError(
      400,
      "This subscription is not a plan purchase",
      "WRONG_SUBSCRIPTION_TYPE",
    );
  }

  const rzpPayment = await fetchRazorpayPayment(razorpay_payment_id);

  // Still settling: the subscription.charged webhook will complete it.
  if (!assertPaymentCaptured(rzpPayment)) return pendingResult();

  const fulfilled = await fulfillPayment({
    tenantId,
    intentId: intent.id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySubscriptionId: razorpay_subscription_id,
    paymentMethod: rzpPayment.method || null,
    amountPaise: readRazorpayAmount(rzpPayment),
    currency: rzpPayment.currency || "INR",
    source: "AUTOPAY",
    meta,
  });

  return summarizeFulfillment(fulfilled);
}

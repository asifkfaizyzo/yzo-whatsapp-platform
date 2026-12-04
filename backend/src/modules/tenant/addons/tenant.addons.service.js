// backend/src/modules/tenant/addons/tenant.addons.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import razorpay from "../../../config/razorpay.js";
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  evaluateAccess,
  ADDON_STATUS,
  AUTOPAY,
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
} from "../../../lib/access/index.js";
import { computeTaxPaise, getGSTConfig } from "../../../lib/billing.js";
import {
  extractAddOnUnits,
  getOrCreateRazorpayPlanForAddOn,
  verifyRazorpayHmac,
} from "../../../lib/billingPeriod.js";
import {
  createSubscriptionIntent,
  fulfillPayment,
} from "../../../lib/fulfillment/fulfillment.service.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import { logTenantAudit } from "../../audit/tenant.audit.js";
import {
  abandonIntent,
  assertPaymentCaptured,
  describeError,
  fetchRazorpayPayment,
  pendingResult,
  readRazorpayAmount,
  summarizeFulfillment,
} from "../plans/tenant.plans.service.js";


const RECURRING_CYCLES = ["MONTHLY", "QUARTERLY", "ANNUAL"];
const LIVE_MANDATE = [AUTOPAY.ENABLED, AUTOPAY.PENDING, AUTOPAY.PAUSED];
const MIN_CHARGE_PAISE = 100;
const DAY_MS = 86_400_000;


const isTopUp = (addOn) => addOn.type === "ONE_TIME_TOPUP";


/**
 * The single purchase gate for every add-on purchase.
 * Returns null when the tenant may buy, otherwise { status, code, message }.
 * Account state comes from evaluateAccess; the subscription must be effectively ACTIVE
 * (not trialing, not in grace, not blocked, not expired).
 */
export function addOnPurchaseRefusal(tenant, now = new Date()) {
  const access = evaluateAccess(tenant, tenant.subscription || null, now);

  if (!access.canUseApp && !access.canUseBilling) {
    return {
      status: 403,
      code: access.code || "ACCOUNT_NOT_OPERATIONAL",
      message: access.message || "Your account cannot make purchases right now",
    };
  }

  switch (access.subscriptionState) {
    case SUBSCRIPTION.ACTIVE:
      return null;
    case SUBSCRIPTION.BLOCKED:
      return {
        status: 403,
        code: "SUBSCRIPTION_BLOCKED",
        message: "Your subscription is blocked. Please contact support.",
      };
    case SUBSCRIPTION.TRIALING:
      return {
        status: 400,
        code: "BASE_PLAN_REQUIRED",
        message: "Add-ons can be bought once you move from the free trial to a paid plan.",
      };
    case SUBSCRIPTION_GRACE:
      return {
        status: 400,
        code: "BASE_PLAN_REQUIRED",
        message: "Please renew your plan before buying add-ons.",
      };
    default:
      return {
        status: 400,
        code: "BASE_PLAN_REQUIRED",
        message: "Please buy or renew a plan before buying add-ons.",
      };
  }
}


function taxView(tax) {
  return {
    basePaise: tax.baseAmount,
    gstPaise: tax.gstAmount,
    totalPaise: tax.totalAmount,
    baseRupees: Number((tax.baseAmount / 100).toFixed(2)),
    gstRupees: Number((tax.gstAmount / 100).toFixed(2)),
    totalRupees: Number((tax.totalAmount / 100).toFixed(2)),
    gstPercent: tax.gstPercent,
    gstEnabled: tax.gstEnabled,
    pricingType: tax.pricingType,
  };
}


async function loadTenant(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });
  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
  return tenant;
}


async function auditSafe(tenantId, meta, payload) {
  try {
    await logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || "Tenant",
      module: "BILLING",
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      ...payload,
    });
  } catch (err) {
    logger.warn("Non-fatal add-on audit error", { error: err?.message });
  }
}


/**
 * GET /tenant/billing/addons/available
 */
export async function listAvailableAddOnsService(tenantId) {
  const now = new Date();
  const [tenant, gstConfig] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    }),
    getGSTConfig(),
  ]);

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const planId = tenant.subscription?.planId;
  const addOns = planId
    ? await prisma.planAddOn.findMany({
        where: {
          isActive: true,
          plans: { some: { id: planId } },
        },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      })
    : [];

  const refusal = addOnPurchaseRefusal(tenant, now);

  return addOns.map((addOn) => {
    const topUp = isTopUp(addOn);
    const unitPrice = Number(addOn.price || 0);
    const misconfigured =
      unitPrice <= 0 || (!topUp && !RECURRING_CYCLES.includes(addOn.billingCycle));

    let unavailableReason = null;
    let unavailableMessage = null;
    if (misconfigured) {
      unavailableReason = "ADDON_NOT_PURCHASABLE";
      unavailableMessage = "This add-on cannot be purchased right now.";
    } else if (refusal) {
      unavailableReason = refusal.code;
      unavailableMessage = refusal.message;
    }

    return {
      id: addOn.id,
      name: addOn.name,
      key: addOn.key,
      description: addOn.description,
      type: addOn.type,
      billingCycle: topUp ? "ONE_TIME" : addOn.billingCycle,
      entitlementKey: addOn.entitlementKey,
      unitsPerPurchase: extractAddOnUnits(addOn),
      requiresBasePlan: true,
      supportsAutopay: !topUp,
      isPurchasable: unavailableReason === null,
      unavailableReason,
      unavailableMessage,
      pricing: taxView(computeTaxPaise(unitPrice, gstConfig)),
    };
  });
}


/**
 * GET /tenant/billing/addons/mine
 */
export async function listTenantAddOnsService(tenantId) {
  const now = new Date();
  const rows = await prisma.tenantAddOn.findMany({
    where: { tenantId },
    include: { addOn: true },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) => {
    const expired = row.expiresAt ? new Date(row.expiresAt).getTime() <= now.getTime() : false;
    const effectiveStatus =
      row.status === ADDON_STATUS.ACTIVE && expired ? ADDON_STATUS.EXPIRED : row.status;
    const daysRemaining =
      row.expiresAt && !expired
        ? Math.ceil((new Date(row.expiresAt).getTime() - now.getTime()) / DAY_MS)
        : 0;

    return {
      id: row.id,
      addOnId: row.addOnId,
      name: row.addOn?.name || "Add-On",
      key: row.addOn?.key || null,
      type: row.addOn?.type || "RECURRING",
      billingCycle: row.addOn?.billingCycle || null,
      quantity: row.quantity,
      totalUnits: row.addOn ? extractAddOnUnits(row.addOn) * row.quantity : null,
      status: row.status,
      effectiveStatus,
      source: row.source,
      autopayStatus: row.autopayStatus,
      hasMandate: Boolean(
        row.razorpaySubscriptionId && LIVE_MANDATE.includes(row.autopayStatus),
      ),
      startsAt: row.startsAt,
      expiresAt: row.expiresAt,
      daysRemaining,
      cancelRequestedAt: row.cancelRequestedAt,
      createdAt: row.createdAt,
    };
  });
}


/**
 * POST /tenant/billing/addons/purchase
 * Intent first. Price, add-on and quantity are all decided here on the server.
 */
export async function purchaseAddOnService(tenantId, { addOnId, quantity = 1, autoPay = false }) {
  const now = new Date();
  const tenant = await loadTenant(tenantId);

  const refusal = addOnPurchaseRefusal(tenant, now);
  if (refusal) throw new HttpError(refusal.status, refusal.message, refusal.code);

  const addOn = await prisma.planAddOn.findUnique({
    where: { id: addOnId },
    include: { plans: { select: { id: true } } },
  });
  if (!addOn || !addOn.isActive) {
    throw new HttpError(404, "Add-on not found or no longer available", "ADDON_NOT_FOUND");
  }

  const activePlanId = tenant.subscription?.planId;
  const isLinkedToPlan = Boolean(
    activePlanId && addOn.plans?.some((p) => p.id === activePlanId),
  );
  if (!isLinkedToPlan) {
    throw new HttpError(
      403,
      "This add-on is not available for your current subscription plan",
      "ADDON_NOT_AVAILABLE_FOR_PLAN",
    );
  }

  const topUp = isTopUp(addOn);
  const qty = Math.max(1, Number(quantity) || 1);
  const unitPrice = Number(addOn.price || 0);

  if (unitPrice <= 0) {
    throw new HttpError(400, "This add-on cannot be purchased", "ADDON_NOT_PURCHASABLE");
  }
  if (autoPay && topUp) {
    throw new HttpError(400, "AutoPay is not available for one-time top-ups", "AUTOPAY_NOT_SUPPORTED");
  }
  if (!topUp) {
    if (!RECURRING_CYCLES.includes(addOn.billingCycle)) {
      throw new HttpError(400, "This add-on is not configured for recurring billing", "ADDON_MISCONFIGURED");
    }

    const liveMandate = await prisma.tenantAddOn.findFirst({
      where: {
        tenantId,
        addOnId: addOn.id,
        status: ADDON_STATUS.ACTIVE,
        autopayStatus: { in: LIVE_MANDATE },
      },
      select: { id: true },
    });
    if (liveMandate) {
      throw new HttpError(409, "This add-on is already on AutoPay", "ADDON_MANDATE_ACTIVE");
    }
  }

  const useMandate = !topUp && autoPay === true;
  const billingCycle = topUp ? "ONE_TIME" : addOn.billingCycle;

  // Razorpay charges (per-unit total incl. GST) x quantity on a mandate, so that is what we expect.
  const gstConfig = await getGSTConfig();
  let tax;
  if (useMandate) {
    const unit = computeTaxPaise(unitPrice, gstConfig);
    tax = {
      ...unit,
      baseAmount: unit.baseAmount * qty,
      gstAmount: unit.gstAmount * qty,
      totalAmount: unit.totalAmount * qty,
    };
  } else {
    tax = computeTaxPaise(unitPrice * qty, gstConfig);
  }

  if (tax.totalAmount < MIN_CHARGE_PAISE) {
    throw new HttpError(400, "Amount is below the minimum chargeable amount", "INVALID_AMOUNT");
  }

  const prefill = {
    name: tenant.tenantName,
    email: tenant.email,
    contact: tenant.phone || "",
  };
  const addOnSummary = { id: addOn.id, name: addOn.name, type: addOn.type };

  // AutoPay: Razorpay subscription
  if (useMandate) {
    const rzpPlanId = await getOrCreateRazorpayPlanForAddOn(addOn);

    const { intent } = await createSubscriptionIntent({
      tenantId,
      purchaseType: "ADDON",
      addOnId: addOn.id,
      billingCycle,
      quantity: qty,
    });

    try {
      if (intent.expectedAmount !== tax.totalAmount) {
        await prisma.subscriptionIntent.update({
          where: { id: intent.id },
          data: { expectedAmount: tax.totalAmount },
        });
      }

      const totalCount = billingCycle === "ANNUAL" ? 5 : billingCycle === "QUARTERLY" ? 20 : 60;
      const rzpSubscription = await razorpay.subscriptions.create({
        plan_id: rzpPlanId,
        total_count: totalCount,
        quantity: qty,
        customer_notify: 1,
        notes: {
          intentId: intent.id,
          tenantId,
          addOnId: addOn.id,
          billingCycle,
          purchaseType: "ADDON",
        },
      });

      await prisma.subscriptionIntent.update({
        where: { id: intent.id },
        data: { razorpaySubscriptionId: rzpSubscription.id, razorpayPlanId: rzpPlanId },
      });

      return {
        mode: "SUBSCRIPTION",
        intentId: intent.id,
        subscriptionId: rzpSubscription.id,
        key: process.env.RAZORPAY_KEY_ID,
        addOn: addOnSummary,
        quantity: qty,
        billingCycle,
        currency: "INR",
        tax: taxView(tax),
        prefill,
      };
    } catch (err) {
      await abandonIntent(intent.id, err);
      if (err instanceof HttpError) throw err;
      logger.error("Add-on subscription creation failed", { tenantId, error: describeError(err) });
      throw new HttpError(
        502,
        "Could not start the autopay setup. Please try again.",
        "SUBSCRIPTION_CREATE_FAILED",
      );
    }
  }

  // One-time: Razorpay order
  const { intent } = await createSubscriptionIntent({
    tenantId,
    purchaseType: topUp ? "TOPUP" : "ADDON",
    addOnId: addOn.id,
    billingCycle,
    quantity: qty,
  });

  try {
    const order = await razorpay.orders.create({
      amount: tax.totalAmount,
      currency: "INR",
      receipt: intent.id.slice(0, 40),
      notes: {
        intentId: intent.id,
        tenantId,
        addOnId: addOn.id,
        quantity: String(qty),
        purchaseType: topUp ? "TOPUP" : "ADDON",
      },
    });

    // SubscriptionIntent has no order-id column; this Payment row is the order <-> intent link.
    await prisma.payment.create({
      data: {
        tenantId,
        purchaseType: topUp ? "TOPUP" : "ADDON",
        planName: addOn.name,
        addOnId: addOn.id,
        billingCycle,
        quantity: qty,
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

    return {
      mode: "ORDER",
      intentId: intent.id,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID,
      addOn: addOnSummary,
      quantity: qty,
      billingCycle,
      tax: taxView(tax),
      prefill,
    };
  } catch (err) {
    await abandonIntent(intent.id, err);
    if (err instanceof HttpError) throw err;
    logger.error("Add-on order creation failed", { tenantId, error: describeError(err) });
    throw new HttpError(
      502,
      "Could not start the payment. Please try again.",
      "ORDER_CREATE_FAILED",
    );
  }
}


/**
 * POST /tenant/billing/addons/verify
 * Same flow as the plans verify: signature, our own record, the real payment from Razorpay
 * (amount always from Razorpay), then the shared idempotent fulfillment.
 */
export async function verifyAddOnPaymentService(
  tenantId,
  { razorpay_order_id, razorpay_payment_id, razorpay_subscription_id, razorpay_signature },
  meta = {},
) {
  const isSubscription = Boolean(razorpay_subscription_id);

  const signedData = isSubscription
    ? `${razorpay_payment_id}|${razorpay_subscription_id}`
    : `${razorpay_order_id}|${razorpay_payment_id}`;

  // Deliberately no database write on a bad signature (see the plans verify).
  if (!verifyRazorpayHmac(signedData, razorpay_signature)) {
    logger.warn("Add-on verify: invalid signature", { tenantId });
    throw new HttpError(400, "Payment verification failed: invalid signature.", "INVALID_SIGNATURE");
  }

  let intent = null;
  if (isSubscription) {
    intent = await prisma.subscriptionIntent.findUnique({
      where: { razorpaySubscriptionId: razorpay_subscription_id },
    });
    if (intent && intent.tenantId !== tenantId) intent = null;
  } else {
    const paymentRow = await prisma.payment.findFirst({
      where: { razorpayOrderId: razorpay_order_id, tenantId },
      select: { intentId: true },
    });
    if (paymentRow?.intentId) {
      intent = await prisma.subscriptionIntent.findFirst({
        where: { id: paymentRow.intentId, tenantId },
      });
    }
  }

  if (!intent) {
    throw new HttpError(404, "No matching checkout found for this payment", "INTENT_NOT_FOUND");
  }
  if (intent.purchaseType === "PLAN") {
    throw new HttpError(400, "This payment belongs to a plan checkout", "WRONG_PURCHASE_TYPE");
  }

  const rzpPayment = await fetchRazorpayPayment(razorpay_payment_id);

  if (!isSubscription && rzpPayment?.order_id !== razorpay_order_id) {
    throw new HttpError(
      400,
      "This payment does not belong to the given order.",
      "PAYMENT_ORDER_MISMATCH",
    );
  }

  // Still settling: the Razorpay webhook will complete it.
  if (!assertPaymentCaptured(rzpPayment)) return pendingResult();

  const fulfilled = await fulfillPayment({
    tenantId,
    intentId: intent.id,
    razorpayPaymentId: razorpay_payment_id,
    razorpayOrderId: isSubscription ? null : razorpay_order_id,
    razorpaySubscriptionId: isSubscription ? razorpay_subscription_id : null,
    paymentMethod: rzpPayment.method || (isSubscription ? "autopay" : null),
    amountPaise: readRazorpayAmount(rzpPayment),
    currency: rzpPayment.currency || "INR",
    source: isSubscription ? "AUTOPAY" : "ONLINE",
    meta,
  });

  return summarizeFulfillment(fulfilled);
}


async function loadOwnedAddOn(tenantId, tenantAddOnId) {
  const item = await prisma.tenantAddOn.findFirst({
    where: { id: tenantAddOnId, tenantId },
    include: { addOn: true },
  });
  if (!item) throw new HttpError(404, "Add-on not found", "ADDON_NOT_FOUND");
  return item;
}


/** Pause and resume only make sense on a running add-on whose AutoPay is not being cancelled. */
function assertAutopayChangeable(item) {
  if (item.status !== ADDON_STATUS.ACTIVE) {
    throw new HttpError(409, "This add-on is no longer active", "ADDON_NOT_ACTIVE");
  }
  if (item.cancelRequestedAt) {
    throw new HttpError(409, "AutoPay cancellation is already in progress", "AUTOPAY_CANCELLING");
  }
}


/**
 * POST /tenant/billing/addons/:id/cancel-autopay
 * Stops future charges. The add-on keeps running until expiresAt (days never pause).
 */
export async function cancelAddOnAutopayService(tenantId, tenantAddOnId, { reason } = {}, meta = {}) {
  const now = new Date();
  const item = await loadOwnedAddOn(tenantId, tenantAddOnId);

  if (!item.razorpaySubscriptionId || !LIVE_MANDATE.includes(item.autopayStatus)) {
    throw new HttpError(400, "This add-on has no active AutoPay to cancel", "NO_ACTIVE_MANDATE");
  }

  // Cancel at cycle end only when a charge cycle is actually running.
  const atCycleEnd = item.autopayStatus === AUTOPAY.ENABLED;
  const cancelReason = reason || "TENANT_CANCELLED_ADDON_AUTOPAY";

  await prisma.$transaction(async (tx) => {
    await tx.tenantAddOn.update({
      where: { id: item.id },
      data: { cancelRequestedAt: item.cancelRequestedAt || now },
    });

    await tx.razorpayCancelTask.upsert({
      where: { razorpaySubscriptionId: item.razorpaySubscriptionId },
      create: {
        tenantId,
        razorpaySubscriptionId: item.razorpaySubscriptionId,
        tenantAddOnId: item.id,
        atCycleEnd,
        reason: cancelReason,
      },
      update: {},
    });
  });

  kickCancelWorker();

  await auditSafe(tenantId, meta, {
    action: "ADDON_CANCELLED",
    targetId: item.id,
    targetRef: item.addOn?.name || item.addOnId,
    details: {
      autopayOnly: true,
      reason: reason || null,
      atCycleEnd,
      accessUntil: item.expiresAt,
    },
  });

  return {
    success: true,
    message: item.expiresAt
      ? `AutoPay cancelled. This add-on stays active until ${new Date(item.expiresAt).toLocaleDateString("en-IN")}.`
      : "AutoPay cancelled.",
    accessUntil: item.expiresAt,
  };
}


/**
 * POST /tenant/billing/addons/:id/pause
 * Asks Razorpay to pause. autopayStatus is written only by the Razorpay webhook.
 */
export async function pauseAddOnAutopayService(tenantId, tenantAddOnId, meta = {}) {
  const item = await loadOwnedAddOn(tenantId, tenantAddOnId);

  if (!item.razorpaySubscriptionId) {
    throw new HttpError(400, "This add-on has no AutoPay mandate", "NO_MANDATE");
  }
  assertAutopayChangeable(item);
  if (item.autopayStatus === AUTOPAY.PAUSED) {
    throw new HttpError(400, "AutoPay is already paused", "ALREADY_PAUSED");
  }
  if (item.autopayStatus !== AUTOPAY.ENABLED) {
    throw new HttpError(400, "AutoPay is not active for this add-on", "AUTOPAY_NOT_ENABLED");
  }

  try {
    await razorpay.subscriptions.pause(item.razorpaySubscriptionId, { pause_at: "now" });
  } catch (err) {
    logger.error("Razorpay add-on pause failed", { tenantId, error: describeError(err) });
    throw new HttpError(502, "Could not pause AutoPay right now. Please try again.", "GATEWAY_ERROR");
  }

  await auditSafe(tenantId, meta, {
    action: "AUTOPAY_STATUS_CHANGED",
    targetId: item.id,
    targetRef: item.addOn?.name || item.addOnId,
    details: { scope: "ADDON", requested: "PAUSED" },
  });

  return {
    success: true,
    message: "Pause requested. AutoPay status will update once Razorpay confirms.",
    autopayStatus: item.autopayStatus,
    pending: true,
  };
}


/**
 * POST /tenant/billing/addons/:id/resume
 */
export async function resumeAddOnAutopayService(tenantId, tenantAddOnId, meta = {}) {
  const item = await loadOwnedAddOn(tenantId, tenantAddOnId);

  if (!item.razorpaySubscriptionId) {
    throw new HttpError(400, "This add-on has no AutoPay mandate", "NO_MANDATE");
  }
  assertAutopayChangeable(item);
  if (item.autopayStatus !== AUTOPAY.PAUSED) {
    throw new HttpError(400, "AutoPay is not currently paused", "NOT_PAUSED");
  }

  try {
    await razorpay.subscriptions.resume(item.razorpaySubscriptionId, { resume_at: "now" });
  } catch (err) {
    logger.error("Razorpay add-on resume failed", { tenantId, error: describeError(err) });
    throw new HttpError(502, "Could not resume AutoPay right now. Please try again.", "GATEWAY_ERROR");
  }

  await auditSafe(tenantId, meta, {
    action: "AUTOPAY_STATUS_CHANGED",
    targetId: item.id,
    targetRef: item.addOn?.name || item.addOnId,
    details: { scope: "ADDON", requested: "ENABLED" },
  });

  return {
    success: true,
    message: "Resume requested. AutoPay status will update once Razorpay confirms.",
    autopayStatus: item.autopayStatus,
    pending: true,
  };
}
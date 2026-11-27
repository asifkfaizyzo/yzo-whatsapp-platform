// backend/src/modules/tenant/addons/tenant.addons.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import razorpay from "../../../config/razorpay.js";
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  effectiveSubscription,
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

const RECURRING_CYCLES = ["MONTHLY", "QUARTERLY", "ANNUAL"];
const BASE_PLAN_STATES = [SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE, SUBSCRIPTION_GRACE];
const LIVE_MANDATE = [AUTOPAY.ENABLED, AUTOPAY.PENDING, AUTOPAY.PAUSED];
const MIN_CHARGE_PAISE = 100;
const DAY_MS = 86_400_000;

const isTopUp = (addOn) => addOn.type === "ONE_TIME_TOPUP";

function hasBasePlan(subscription, now) {
  return BASE_PLAN_STATES.includes(effectiveSubscription(subscription, now).state);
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

function gatewayMessage(err) {
  return err?.error?.description || err?.message || "Unknown gateway error";
}

async function loadActiveTenant(tenantId) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });
  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
  if (tenant.accountStatus !== "ACTIVE") {
    throw new HttpError(403, "Account is not active", "ACCOUNT_INACTIVE");
  }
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

async function abandonIntent(intentId) {
  try {
    await prisma.subscriptionIntent.update({
      where: { id: intentId },
      data: { status: "CANCELLED" },
    });
  } catch (err) {
    logger.warn("Could not cancel abandoned add-on intent", {
      intentId,
      error: err?.message,
    });
  }
}

/**
 * GET /tenant/billing/addons/available
 */
export async function listAvailableAddOnsService(tenantId) {
  const now = new Date();
  const [tenant, gstConfig, addOns] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    }),
    getGSTConfig(),
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const baseOk = hasBasePlan(tenant.subscription, now);

  return addOns.map((addOn) => {
    const topUp = isTopUp(addOn);
    const unitPrice = Number(addOn.price || 0);
    const misconfigured =
      unitPrice <= 0 || (!topUp && !RECURRING_CYCLES.includes(addOn.billingCycle));

    let unavailableReason = null;
    if (misconfigured) unavailableReason = "ADDON_NOT_PURCHASABLE";
    else if (!topUp && !baseOk) unavailableReason = "BASE_PLAN_REQUIRED";

    return {
      id: addOn.id,
      name: addOn.name,
      key: addOn.key,
      description: addOn.description,
      type: addOn.type,
      billingCycle: topUp ? "ONE_TIME" : addOn.billingCycle,
      entitlementKey: addOn.entitlementKey,
      unitsPerPurchase: extractAddOnUnits(addOn),
      requiresBasePlan: !topUp,
      supportsAutopay: !topUp,
      isPurchasable: unavailableReason === null,
      unavailableReason,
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
    const effectiveStatus = row.status === "ACTIVE" && expired ? "EXPIRED" : row.status;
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
  const tenant = await loadActiveTenant(tenantId);

  const addOn = await prisma.planAddOn.findUnique({ where: { id: addOnId } });
  if (!addOn || !addOn.isActive) {
    throw new HttpError(404, "Add-on not found or no longer available", "ADDON_NOT_FOUND");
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
    if (!hasBasePlan(tenant.subscription, now)) {
      throw new HttpError(400, "Recurring add-ons require an active base plan", "BASE_PLAN_REQUIRED");
    }

    const liveMandate = await prisma.tenantAddOn.findFirst({
      where: {
        tenantId,
        addOnId: addOn.id,
        status: "ACTIVE",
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

  // ── AutoPay: Razorpay subscription ──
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
      await abandonIntent(intent.id);
      if (err instanceof HttpError) throw err;
      logger.error("Add-on subscription creation failed", { tenantId, error: gatewayMessage(err) });
      throw new HttpError(502, `Could not start AutoPay: ${gatewayMessage(err)}`, "GATEWAY_ERROR");
    }
  }

  // ── One-time: Razorpay order ──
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
    await abandonIntent(intent.id);
    if (err instanceof HttpError) throw err;
    logger.error("Add-on order creation failed", { tenantId, error: gatewayMessage(err) });
    throw new HttpError(502, `Could not create payment order: ${gatewayMessage(err)}`, "GATEWAY_ERROR");
  }
}

/**
 * POST /tenant/billing/addons/verify
 * Signature check, then the shared idempotent fulfillment. Nothing from the browser decides the product.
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

  if (!verifyRazorpayHmac(signedData, razorpay_signature)) {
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

  let paymentMethod = isSubscription ? "autopay" : null;
  let amountPaise = null;
  try {
    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    paymentMethod = rzpPayment?.method || paymentMethod;
    amountPaise = rzpPayment?.amount ? Number(rzpPayment.amount) : null;
  } catch (err) {
    logger.warn("Could not fetch add-on payment from Razorpay during verify", {
      error: gatewayMessage(err),
    });
  }

  const fulfilled = await fulfillPayment({
    tenantId,
    intentId: intent.id,
    razorpayPaymentId: razorpay_payment_id,
    razorpayOrderId: isSubscription ? null : razorpay_order_id,
    razorpaySubscriptionId: isSubscription ? razorpay_subscription_id : null,
    paymentMethod,
    amountPaise,
    currency: "INR",
    source: isSubscription ? "AUTOPAY" : "ONLINE",
    meta,
  });

  return {
    success: true,
    alreadyHandled: Boolean(fulfilled.alreadyHandled),
    blocked: Boolean(fulfilled.blocked),
    paymentId: fulfilled.payment?.id || null,
    invoiceNumber: fulfilled.invoice?.invoiceNumber || null,
  };
}

async function loadOwnedAddOn(tenantId, tenantAddOnId) {
  const item = await prisma.tenantAddOn.findFirst({
    where: { id: tenantAddOnId, tenantId },
    include: { addOn: true },
  });
  if (!item) throw new HttpError(404, "Add-on not found", "ADDON_NOT_FOUND");
  return item;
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
  if (item.autopayStatus === AUTOPAY.PAUSED) {
    throw new HttpError(400, "AutoPay is already paused", "ALREADY_PAUSED");
  }
  if (item.autopayStatus !== AUTOPAY.ENABLED) {
    throw new HttpError(400, "AutoPay is not active for this add-on", "AUTOPAY_NOT_ENABLED");
  }

  try {
    await razorpay.subscriptions.pause(item.razorpaySubscriptionId, { pause_at: "now" });
  } catch (err) {
    logger.error("Razorpay add-on pause failed", { error: gatewayMessage(err) });
    throw new HttpError(502, `Failed to pause AutoPay at gateway: ${gatewayMessage(err)}`, "GATEWAY_ERROR");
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
  if (item.autopayStatus !== AUTOPAY.PAUSED) {
    throw new HttpError(400, "AutoPay is not currently paused", "NOT_PAUSED");
  }

  try {
    await razorpay.subscriptions.resume(item.razorpaySubscriptionId, { resume_at: "now" });
  } catch (err) {
    logger.error("Razorpay add-on resume failed", { error: gatewayMessage(err) });
    throw new HttpError(502, `Failed to resume AutoPay at gateway: ${gatewayMessage(err)}`, "GATEWAY_ERROR");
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
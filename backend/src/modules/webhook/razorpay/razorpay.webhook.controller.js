// backend/src/modules/webhook/razorpay/razorpay.webhook.controller.js (do not remove this comment)
import crypto from "crypto";
import prisma from "../../../config/prisma.js";
import razorpay from "../../../config/razorpay.js";
import logger from "../../../config/logger.js";
import {
  setPlanAutopay,
  setAddOnAutopay,
  applyPaymentStatus,
  AUTOPAY,
  PAYMENT_STATUS,
} from "../../../lib/access/index.js";
import { fulfillPayment } from "../../../lib/fulfillment/fulfillment.service.js";
import { logTenantAudit } from "../../audit/tenant.audit.js";
import { createSuperAdminNotification } from "../../superadmin-notifications/superadminNotification.service.js";
import {
  sendSubscriptionPausedEmail,
  sendPauseAdminAlertEmail,
  sendSubscriptionResumedEmail,
  sendResumeAdminAlertEmail,
} from "../../email/index.js";

const PROVIDER = "RAZORPAY_PLATFORM";
const SYSTEM_META = { actorType: "SYSTEM", actorName: "Razorpay Webhook" };

// Cancel tasks that a Razorpay "cancelled" confirmation closes.
const OPEN_TASK_STATUSES = ["PENDING", "GAVE_UP"];

// A charge on a mandate in one of these Razorpay states does not prove the
// mandate is healthy, so it must not flip our status to ENABLED.
const UNHEALTHY_SUBSCRIPTION_STATUSES = new Set([
  "cancelled",
  "completed",
  "expired",
  "halted",
  "paused",
]);

/* ───────────────────────── helpers ───────────────────────── */

function describeError(err) {
  return err?.error?.description || err?.message || String(err);
}

async function safely(label, fn) {
  try {
    await fn();
  } catch (err) {
    logger.error(`${label} failed`, { error: describeError(err) });
  }
}

/**
 * Timing-safe HMAC check against the raw request bytes.
 */
function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !secret || typeof signature !== "string" || !signature) return false;
  try {
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
    const provided = Buffer.from(signature, "hex");
    if (provided.length !== expected.length) return false;
    return crypto.timingSafeEqual(provided, expected);
  } catch {
    return false;
  }
}

function toDate(unixSeconds) {
  return unixSeconds ? new Date(Number(unixSeconds) * 1000) : new Date();
}

function formatRupees(paise) {
  return (Number(paise || 0) / 100).toFixed(2);
}

/**
 * Records the event. A unique-violation means we have seen this event id
 * before, which is normal for Razorpay retries and concurrent deliveries.
 */
async function claimEvent(eventId, eventType, event) {
  try {
    await prisma.webhookEvent.create({
      data: {
        provider: PROVIDER,
        eventId,
        eventType,
        payload: event,
        processed: false,
      },
    });
    return { duplicate: false, processed: false };
  } catch (err) {
    if (err?.code !== "P2002") throw err;
    const existing = await prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: PROVIDER, eventId } },
    });
    return { duplicate: true, processed: Boolean(existing?.processed) };
  }
}

/* ───────────────────────── mandates ───────────────────────── */

/**
 * Finds which of our records owns a Razorpay subscription (mandate) id.
 * Returns null for a mandate that is not currently bound to anything, such as
 * a replaced or already-detached one.
 */
async function findMandate(db, subscriptionId) {
  if (!subscriptionId) return null;

  const planSub = await db.tenantSubscription.findUnique({
    where: { razorpaySubscriptionId: subscriptionId },
    select: { tenantId: true, autopayStatus: true },
  });
  if (planSub) {
    return {
      kind: "PLAN",
      id: null,
      tenantId: planSub.tenantId,
      autopayStatus: planSub.autopayStatus,
      name: null,
    };
  }

  const addOn = await db.tenantAddOn.findUnique({
    where: { razorpaySubscriptionId: subscriptionId },
    select: {
      id: true,
      tenantId: true,
      autopayStatus: true,
      addOn: { select: { name: true } },
    },
  });
  if (addOn) {
    return {
      kind: "ADDON",
      id: addOn.id,
      tenantId: addOn.tenantId,
      autopayStatus: addOn.autopayStatus,
      name: addOn.addOn?.name || null,
    };
  }

  return null;
}

/**
 * Moves the owning record's autopayStatus to `target` (the webhook is the only
 * writer allowed to do this). Returns whether anything actually changed.
 */
async function changeMandateStatus(subscriptionId, target) {
  return prisma.$transaction(async (tx) => {
    const mandate = await findMandate(tx, subscriptionId);
    if (!mandate) return { found: false, applied: false };

    if (mandate.autopayStatus === target) {
      return { found: true, applied: false, mandate, from: mandate.autopayStatus };
    }

    if (mandate.kind === "PLAN") {
      await setPlanAutopay(tx, mandate.tenantId, target, {
        via: "WEBHOOK",
        strict: false,
      });
    } else {
      await setAddOnAutopay(tx, mandate.id, target, {
        via: "WEBHOOK",
        strict: false,
      });
    }

    const after = await findMandate(tx, subscriptionId);
    return {
      found: true,
      applied: after?.autopayStatus === target,
      mandate,
      from: mandate.autopayStatus,
    };
  });
}

async function auditMandateChange(result, target, subscriptionId, eventType) {
  await safely("Autopay audit log", () =>
    logTenantAudit({
      tenantId: result.mandate.tenantId,
      ...SYSTEM_META,
      action: "AUTOPAY_STATUS_CHANGED",
      module: "BILLING",
      targetId: result.mandate.id || null,
      targetRef: subscriptionId,
      details: {
        autopayStatus: target,
        from: result.from,
        mandate: result.mandate.kind,
        addOnName: result.mandate.name,
        event: eventType,
        confirmed: true,
      },
    }),
  );
}

/**
 * Applies a Razorpay mandate lifecycle event to the record that owns the
 * mandate. A mandate we do not own any more is ignored on purpose.
 */
async function applyMandateEvent(eventType, subEntity, target) {
  const subscriptionId = subEntity?.id;
  if (!subscriptionId) {
    logger.warn("Razorpay mandate event without a subscription id", { eventType });
    return null;
  }

  const result = await changeMandateStatus(subscriptionId, target);

  if (!result.found) {
    logger.info("Razorpay mandate event for a mandate not bound to a plan or add-on; ignored", {
      eventType,
      subscriptionId,
    });
    return result;
  }

  if (result.applied) {
    await auditMandateChange(result, target, subscriptionId, eventType);
  }
  return result;
}

/**
 * Marks any queued cancel task for this mandate as done, because Razorpay has
 * confirmed it is cancelled. Safe whether or not the mandate is still bound.
 */
async function closeCancelTasks(subscriptionId, eventType) {
  if (!subscriptionId) return;
  const { count } = await prisma.razorpayCancelTask.updateMany({
    where: {
      razorpaySubscriptionId: subscriptionId,
      status: { in: OPEN_TASK_STATUSES },
    },
    data: {
      status: "DONE",
      completedAt: new Date(),
      lastError: `Confirmed by Razorpay webhook (${eventType})`,
    },
  });
  if (count > 0) {
    logger.info("Razorpay cancel task closed by webhook", { subscriptionId, eventType });
  }
}

/**
 * Tells the tenant (and the platform admin) that a pause or resume has been
 * confirmed. Fire-and-forget so the webhook answers quickly.
 */
async function sendPlanPauseResumeEmails(tenantId, paused) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { email: true, tenantName: true },
  });
  if (!tenant) return;

  const tenantName = tenant.tenantName || tenant.email;
  const label = paused ? "pause" : "resume";

  if (tenant.email) {
    const sendTenant = paused ? sendSubscriptionPausedEmail : sendSubscriptionResumedEmail;
    Promise.resolve(sendTenant(tenant.email, { tenantName })).catch((err) =>
      logger.warn(`Non-fatal ${label} confirmation email error`, {
        error: describeError(err),
      }),
    );
  }

  const adminEmail = process.env.ADMIN_ALERT_EMAIL;
  if (!adminEmail) {
    logger.warn(`${label} admin alert skipped: ADMIN_ALERT_EMAIL is not set`);
    return;
  }
  const sendAdmin = paused ? sendPauseAdminAlertEmail : sendResumeAdminAlertEmail;
  Promise.resolve(
    sendAdmin(adminEmail, { tenantName, tenantEmail: tenant.email }),
  ).catch((err) =>
    logger.warn(`Non-fatal ${label} admin alert email error`, {
      error: describeError(err),
    }),
  );
}

async function handlePauseResume(eventType, subEntity, target) {
  const result = await applyMandateEvent(eventType, subEntity, target);
  if (result?.found && result.applied && result.mandate.kind === "PLAN") {
    await safely("Pause/resume emails", () =>
      sendPlanPauseResumeEmails(
        result.mandate.tenantId,
        target === AUTOPAY.PAUSED,
      ),
    );
  }
}

async function handleMandateEnded(eventType, subEntity) {
  await applyMandateEvent(eventType, subEntity, AUTOPAY.CANCELLED);
  await closeCancelTasks(subEntity?.id, eventType);
}

/* ───────────────────────── charges ───────────────────────── */

/**
 * Finds the tenant a mandate charge belongs to: the bound mandate first, then
 * the checkout intent (first charge before verify), then the notes we set
 * ourselves when creating the subscription.
 */
async function resolveChargeTenantId(subEntity) {
  const mandate = await findMandate(prisma, subEntity.id);
  if (mandate) return mandate.tenantId;

  const intent = await prisma.subscriptionIntent.findUnique({
    where: { razorpaySubscriptionId: subEntity.id },
    select: { tenantId: true },
  });
  if (intent) return intent.tenantId;

  return subEntity.notes?.tenantId || null;
}

/**
 * A captured charge proves the mandate is live. This also covers the case
 * where "activated" arrived before verify had bound the mandate.
 */
async function confirmMandateAfterCharge(subEntity) {
  if (UNHEALTHY_SUBSCRIPTION_STATUSES.has(subEntity.status)) return;

  const mandate = await findMandate(prisma, subEntity.id);
  if (!mandate) return;
  if (
    mandate.autopayStatus !== AUTOPAY.PENDING &&
    mandate.autopayStatus !== AUTOPAY.FAILED
  ) {
    return;
  }

  const result = await changeMandateStatus(subEntity.id, AUTOPAY.ENABLED);
  if (result.found && result.applied) {
    await auditMandateChange(result, AUTOPAY.ENABLED, subEntity.id, "subscription.charged");
  }
}

async function handleSubscriptionCharged(subEntity, payEntity) {
  if (!subEntity?.id || !payEntity) {
    logger.warn("subscription.charged without subscription or payment entity");
    return;
  }
  if (payEntity.status !== "captured") {
    logger.info("subscription.charged for a payment that is not captured; ignored", {
      paymentId: payEntity.id,
      status: payEntity.status,
    });
    return;
  }

  const tenantId = await resolveChargeTenantId(subEntity);
  if (!tenantId) {
    logger.error("Captured autopay charge could not be matched to a tenant", {
      razorpayPaymentId: payEntity.id,
      razorpaySubscriptionId: subEntity.id,
      amount: payEntity.amount,
    });
    return;
  }

  const fulfilled = await fulfillPayment({
    tenantId,
    razorpayPaymentId: payEntity.id,
    razorpayOrderId: payEntity.order_id || null,
    razorpaySubscriptionId: subEntity.id,
    paymentMethod: payEntity.method,
    amountPaise: Number(payEntity.amount),
    currency: payEntity.currency || "INR",
    paidAt: toDate(payEntity.created_at),
    source: "AUTOPAY",
    meta: SYSTEM_META,
  });

  logger.info("Autopay charge processed", {
    tenantId,
    razorpayPaymentId: payEntity.id,
    kind: fulfilled?.kind,
  });

  await confirmMandateAfterCharge(subEntity);
}

async function handleOrderPaid(orderEntity, payEntity) {
  if (!orderEntity?.id || !payEntity) {
    logger.warn("order.paid without order or payment entity");
    return;
  }

  // Subscription charges also raise order.paid; they are handled by
  // subscription.charged.
  if (payEntity.invoice_id) {
    logger.info("order.paid for a subscription charge; handled by subscription.charged", {
      orderId: orderEntity.id,
    });
    return;
  }

  if (payEntity.status !== "captured") return;

  // Our own checkout row is the trusted link between an order and a tenant.
  const row = await prisma.payment.findFirst({
    where: { razorpayOrderId: orderEntity.id },
    orderBy: { createdAt: "asc" },
    select: { tenantId: true, intentId: true },
  });

  const tenantId = row?.tenantId || orderEntity.notes?.tenantId || null;
  if (!tenantId) {
    logger.info("order.paid for an order that does not belong to a tenant checkout; ignored", {
      orderId: orderEntity.id,
    });
    return;
  }

  const fulfilled = await fulfillPayment({
    tenantId,
    intentId: row?.intentId || null,
    razorpayPaymentId: payEntity.id,
    razorpayOrderId: orderEntity.id,
    paymentMethod: payEntity.method,
    amountPaise: Number(payEntity.amount),
    currency: payEntity.currency || "INR",
    paidAt: toDate(payEntity.created_at),
    source: "ONLINE",
    meta: SYSTEM_META,
  });

  logger.info("Order payment processed", {
    tenantId,
    razorpayPaymentId: payEntity.id,
    kind: fulfilled?.kind,
  });
}

async function handlePaymentFailed(payEntity) {
  if (!payEntity?.id || !payEntity.order_id) return;

  await prisma.$transaction(async (tx) => {
    // This attempt is already recorded.
    const seen = await tx.payment.findUnique({
      where: { razorpayPaymentId: payEntity.id },
      select: { id: true },
    });
    if (seen) return;

    // Only the checkout row that has not been tied to an attempt yet.
    const pending = await tx.payment.findFirst({
      where: {
        razorpayOrderId: payEntity.order_id,
        razorpayPaymentId: null,
        status: { in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING] },
      },
      orderBy: { createdAt: "asc" },
    });
    if (!pending) return;

    await applyPaymentStatus(tx, pending.id, PAYMENT_STATUS.FAILED, {
      strict: false,
      data: {
        failureCode: payEntity.error_code || null,
        failureReason: payEntity.error_description || null,
        razorpayPaymentId: payEntity.id,
      },
    });
  });
}

/* ───────────────────────── refunds ───────────────────────── */

/**
 * Refund events carry one refund, and Razorpay sends both "created" and
 * "processed" for it. The total is therefore read from Razorpay's own
 * amount_refunded, which makes every delivery idempotent.
 */
async function handleRefund(refundEntity) {
  const razorpayPaymentId = refundEntity?.payment_id;
  if (!razorpayPaymentId) return;

  let remote;
  try {
    remote = await razorpay.payments.fetch(razorpayPaymentId);
  } catch (err) {
    // Throwing makes Razorpay retry the event later.
    throw new Error(
      `Could not fetch payment ${razorpayPaymentId} to confirm the refund: ${describeError(err)}`,
    );
  }

  const refundedTotal = Number(remote?.amount_refunded);
  if (!Number.isInteger(refundedTotal) || refundedTotal < 0) {
    throw new Error(`Razorpay returned no valid amount_refunded for ${razorpayPaymentId}`);
  }

  const outcome = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { razorpayPaymentId } });
    if (!payment) return { found: false };

    if (
      payment.status !== PAYMENT_STATUS.CAPTURED &&
      payment.status !== PAYMENT_STATUS.PARTIALLY_REFUNDED &&
      payment.status !== PAYMENT_STATUS.REFUNDED
    ) {
      return { found: true, applied: false, skippedStatus: payment.status };
    }

    const refundedPaise = Math.min(payment.totalAmount, refundedTotal);
    const previous = payment.refundedAmount || 0;
    if (refundedPaise <= previous) return { found: true, applied: false };

    const next =
      refundedPaise >= payment.totalAmount
        ? PAYMENT_STATUS.REFUNDED
        : PAYMENT_STATUS.PARTIALLY_REFUNDED;

    const res = await applyPaymentStatus(tx, payment.id, next, {
      strict: false,
      data: {
        refundedAmount: refundedPaise,
        refundedAt: refundEntity.created_at ? toDate(refundEntity.created_at) : new Date(),
      },
    });

    return {
      found: true,
      applied: Boolean(res?.applied),
      payment,
      refundedPaise,
      next,
    };
  });

  if (!outcome.found) {
    logger.warn("Refund event for a payment we have no record of; ignored", {
      razorpayPaymentId,
    });
    return;
  }
  if (outcome.skippedStatus) {
    logger.warn("Refund event for a payment that was never captured; ignored", {
      razorpayPaymentId,
      status: outcome.skippedStatus,
    });
    return;
  }
  if (!outcome.applied) return;

  const { payment, refundedPaise, next } = outcome;
  const full = next === PAYMENT_STATUS.REFUNDED;

  // Access is deliberately not changed by a refund. An admin reviews it.
  await safely("Refund notification", () =>
    createSuperAdminNotification({
      type: "payment_refunded",
      title: full ? "Payment refunded" : "Payment partially refunded",
      message: `${payment.planName || "A payment"} (${payment.purchaseType}) was ${
        full ? "fully" : "partially"
      } refunded: Rs ${formatRupees(refundedPaise)} of Rs ${formatRupees(
        payment.totalAmount,
      )}. The tenant's access has not been changed; review it if needed.`,
      tenantId: payment.tenantId,
      metadata: {
        paymentId: payment.id,
        razorpayPaymentId,
        refundId: refundEntity.id || null,
        refundedAmountPaise: refundedPaise,
        totalAmountPaise: payment.totalAmount,
        status: next,
      },
    }),
  );
}

/* ───────────────────────── dispatch ───────────────────────── */

async function dispatchEvent(eventType, payload) {
  const subEntity = payload.subscription?.entity;
  const payEntity = payload.payment?.entity;

  switch (eventType) {
    case "subscription.authenticated":
      // Binding the mandate is done by fulfillPayment, not by this event.
      logger.info("Razorpay mandate authenticated", { subscriptionId: subEntity?.id });
      break;

    case "subscription.activated":
      await applyMandateEvent(eventType, subEntity, AUTOPAY.ENABLED);
      break;

    case "subscription.charged":
      await handleSubscriptionCharged(subEntity, payEntity);
      break;

    case "subscription.halted":
      await applyMandateEvent(eventType, subEntity, AUTOPAY.FAILED);
      break;

    case "subscription.paused":
      await handlePauseResume(eventType, subEntity, AUTOPAY.PAUSED);
      break;

    case "subscription.resumed":
      await handlePauseResume(eventType, subEntity, AUTOPAY.ENABLED);
      break;

    case "subscription.cancelled":
    case "subscription.completed":
      await handleMandateEnded(eventType, subEntity);
      break;

    case "order.paid":
      await handleOrderPaid(payload.order?.entity, payEntity);
      break;

    case "payment.failed":
      await handlePaymentFailed(payEntity);
      break;

    case "refund.created":
    case "refund.processed":
      await handleRefund(payload.refund?.entity);
      break;

    default:
      logger.info(`Unhandled Razorpay event: ${eventType}`);
      break;
  }
}

/**
 * Razorpay platform webhook: raw-body signature check, event dedup through
 * WebhookEvent, then dispatch. A failure returns 500 so Razorpay retries, and
 * the event stays unprocessed until it succeeds.
 */
export async function handleRazorpayWebhook(req, res) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    logger.error("RAZORPAY_WEBHOOK_SECRET is not set; cannot verify webhooks");
    return res.status(500).json({ error: "Webhook is not configured" });
  }

  if (!req.rawBody) {
    logger.error("Razorpay webhook arrived without a raw body; check the raw-body capture in app.js");
    return res.status(400).json({ error: "Missing raw body" });
  }

  const rawBody = Buffer.isBuffer(req.rawBody)
    ? req.rawBody
    : Buffer.from(String(req.rawBody), "utf8");
  const signature = req.headers["x-razorpay-signature"];

  if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
    logger.warn("Invalid Razorpay webhook signature");
    return res.status(400).json({ error: "Invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    logger.warn("Razorpay webhook body is not valid JSON");
    return res.status(400).json({ error: "Invalid payload" });
  }

  const eventType = event?.event;
  if (!eventType) {
    return res.status(400).json({ error: "Missing event type" });
  }

  // Without an event id header, a hash of the body still dedups retries.
  const headerId = req.headers["x-razorpay-event-id"];
  const eventId = headerId
    ? String(headerId)
    : `sha256_${crypto.createHash("sha256").update(rawBody).digest("hex")}`;

  logger.info("Razorpay webhook received", { eventId, eventType });

  try {
    const claim = await claimEvent(eventId, eventType, event);
    if (claim.duplicate && claim.processed) {
      logger.info("Ignoring already processed Razorpay webhook", { eventId, eventType });
      return res.status(200).json({ status: "already_processed" });
    }

    await dispatchEvent(eventType, event.payload || {});

    await prisma.webhookEvent.update({
      where: { provider_eventId: { provider: PROVIDER, eventId } },
      data: { processed: true, processedAt: new Date() },
    });

    return res.status(200).json({ status: "success" });
  } catch (err) {
    logger.error("Razorpay webhook execution error", {
      eventId,
      eventType,
      error: describeError(err),
    });
    return res.status(500).json({ error: "Webhook processing failed" });
  }
}
// backend/src/modules/tenant/billing/tenant.billing.service.js (do not remove this comment)
import fs from "fs";
import prisma from "../../../config/prisma.js";
import razorpay from "../../../config/razorpay.js";
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  evaluateAccess,
  queueMandateCancels,
  AUTOPAY,
} from "../../../lib/access/index.js";
import { formatCurrentSubscriptionSummary } from "../plans/tenant.plans.service.js";
import {
  generateInvoicePDF,
  resolveInvoicePdfPath,
} from "../../../lib/invoice.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import { logTenantAudit } from "../../audit/tenant.audit.js";
import { createSuperAdminNotification } from "../../superadmin-notifications/superadminNotification.service.js";
import {
  sendCancellationConfirmedEmail,
  sendCancellationAdminAlertEmail,
} from "../../email/index.js";

// The mandate states in which a mandate still exists at Razorpay. These are
// the same live states queueMandateCancels works on.
const LIVE_MANDATE_STATES = new Set(["PENDING", "ENABLED", "PAUSED", "FAILED"]);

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
 * Sends an alert to the platform admin. Does nothing when ADMIN_ALERT_EMAIL
 * is not configured, so an alert is never sent to the tenant by mistake.
 */
function sendAdminAlert(label, send) {
  const to = process.env.ADMIN_ALERT_EMAIL;
  if (!to) {
    logger.warn(`${label} skipped: ADMIN_ALERT_EMAIL is not set`);
    return;
  }
  Promise.resolve(send(to)).catch((err) =>
    logger.warn(`Non-fatal ${label} error`, { error: describeError(err) }),
  );
}

function shapeInvoiceRow(inv) {
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    purchaseType: inv.purchaseType,
    planName: inv.planName,
    billingCycle: inv.billingCycle,
    amountPaise: inv.amount,
    amountRupees: Number((inv.amount / 100).toFixed(2)),
    baseAmountPaise: inv.baseAmount,
    gstAmountPaise: inv.gstAmount,
    gstPercent: inv.gstPercent,
    currency: inv.currency,
    status: inv.status,
    periodStart: inv.billingPeriodStart,
    periodEnd: inv.billingPeriodEnd,
    pdfUrl: inv.pdfUrl,
    downloadUrl: `/tenant/billing/invoices/${inv.id}/download`,
    createdAt: inv.createdAt,
  };
}

function shapePaymentRow(p) {
  return {
    id: p.id,
    purchaseType: p.purchaseType,
    planName: p.planName,
    billingCycle: p.billingCycle,
    quantity: p.quantity,
    amountPaise: p.totalAmount,
    amountRupees: Number((p.totalAmount / 100).toFixed(2)),
    refundedAmountPaise: p.refundedAmount,
    refundedAmountRupees: Number((p.refundedAmount / 100).toFixed(2)),
    currency: p.currency,
    status: p.status,
    source: p.source,
    paymentMethod: p.paymentMethod,
    razorpayPaymentId: p.razorpayPaymentId,
    razorpayOrderId: p.razorpayOrderId,
    paidAt: p.paidAt,
    createdAt: p.createdAt,
    invoiceId: p.invoice?.id || null,
    invoiceNumber: p.invoice?.invoiceNumber || null,
  };
}

/* ───────────────────────── reads ───────────────────────── */

/**
 * GET /tenant/billing/overview
 * `accessOverride` is the access result already computed by the
 * requireTenantBilling middleware for this request.
 */
export async function getBillingOverviewService(tenantId, accessOverride = null) {
  const now = new Date();

  const [tenant, recentInvoices, recentPayments, creditPools, activeAddOns] =
    await Promise.all([
      prisma.tenant.findUnique({
        where: { id: tenantId },
        include: {
          subscription: { include: { plan: true, pendingPlan: true } },
        },
      }),
      prisma.invoice.findMany({
        where: { tenantId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.payment.findMany({
        where: { tenantId },
        include: { invoice: { select: { id: true, invoiceNumber: true } } },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.tenantCreditPool.findMany({
        where: { tenantId },
        orderBy: { key: "asc" },
      }),
      prisma.tenantAddOn.findMany({
        where: {
          tenantId,
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        include: { addOn: true },
      }),
    ]);

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const access =
    accessOverride || evaluateAccess(tenant, tenant.subscription, now);

  return {
    subscription: formatCurrentSubscriptionSummary(tenant.subscription, now),
    accessState: {
      state: access.state,
      canUseApp: access.canUseApp,
      canUseBilling: access.canUseBilling,
      code: access.code,
      message: access.message,
      notice: access.notice,
    },
    invoices: recentInvoices.map(shapeInvoiceRow),
    payments: recentPayments.map(shapePaymentRow),
    creditPools: creditPools.map((cp) => ({
      key: cp.key,
      granted: cp.granted,
      consumed: cp.consumed,
      balance: Math.max(0, cp.granted - cp.consumed),
    })),
    activeAddOns: activeAddOns.map((ao) => ({
      id: ao.id,
      name: ao.addOn?.name || "Add-On",
      quantity: ao.quantity,
      expiresAt: ao.expiresAt,
    })),
  };
}

/**
 * GET /tenant/billing/details
 */
export async function getBillingDetailsService(tenantId) {
  const now = new Date();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      subscription: { include: { plan: true, pendingPlan: true } },
    },
  });

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  return {
    subscription: formatCurrentSubscriptionSummary(tenant.subscription, now),
    accountStatus: tenant.accountStatus,
    onboardingStatus: tenant.onboardingStatus,
  };
}

/**
 * GET /tenant/billing/invoices
 */
export async function listTenantInvoicesService(tenantId, query) {
  const { page = 1, limit = 10, status, from, to } = query;
  const skip = (page - 1) * limit;

  const where = { tenantId };
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const [invoices, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.invoice.count({ where }),
  ]);

  return {
    invoices: invoices.map(shapeInvoiceRow),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
}

/**
 * GET /tenant/billing/payments
 */
export async function listTenantPaymentsService(tenantId, query) {
  const { page = 1, limit = 10, status, from, to } = query;
  const skip = (page - 1) * limit;

  const where = { tenantId };
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(from);
    if (to) where.createdAt.lte = new Date(to);
  }

  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: { invoice: { select: { id: true, invoiceNumber: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.payment.count({ where }),
  ]);

  return {
    payments: payments.map(shapePaymentRow),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
}

/* ───────────────────────── invoice PDFs ───────────────────────── */

/**
 * Resolves PDF path from snapshot and generates file if not yet on disk.
 */
export async function resolveOrGenerateInvoicePdf(invoice) {
  const expectedPath = resolveInvoicePdfPath(invoice);

  if (!fs.existsSync(expectedPath)) {
    logger.info("Generating invoice PDF from stored snapshot", {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
    });
    await generateInvoicePDF(invoice);
  }

  return expectedPath;
}

/**
 * GET /tenant/billing/invoices/:invoiceId/download
 */
export async function downloadTenantInvoicePdfService(tenantId, invoiceId) {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, tenantId },
  });

  if (!invoice) {
    throw new HttpError(404, "Invoice not found", "INVOICE_NOT_FOUND");
  }

  const filePath = await resolveOrGenerateInvoicePdf(invoice);
  return { invoice, filePath };
}

/**
 * GET /tenant/billing/payments/:paymentId/invoice
 */
export async function downloadTenantInvoicePdfByPaymentIdService(
  tenantId,
  paymentId,
) {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, tenantId },
    include: { invoice: true },
  });

  if (!payment) {
    throw new HttpError(404, "Payment record not found", "PAYMENT_NOT_FOUND");
  }

  if (!payment.invoice) {
    throw new HttpError(404, "No invoice exists for this payment", "INVOICE_NOT_FOUND");
  }

  const filePath = await resolveOrGenerateInvoicePdf(payment.invoice);
  return { invoice: payment.invoice, filePath };
}

/* ───────────────────────── autopay controls ───────────────────────── */

/**
 * POST /tenant/billing/cancel-autopay (and alias POST /tenant/billing/cancel)
 *
 * Queues cancellation of the plan's autopay mandate. By default a running
 * (ENABLED) mandate is cancelled at the end of the paid cycle; a mandate that
 * never became active is cancelled immediately, because Razorpay rejects a
 * cycle-end cancel for it. With `immediate: true` a running mandate is
 * cancelled now, and a cycle-end cancel that is already queued is upgraded to
 * immediate. Access stays active through planPeriodEnd in every case.
 */
export async function cancelSubscriptionService(
  tenantId,
  { reason, immediate = false } = {},
  meta = {},
) {
  const now = new Date();

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      subscription: { include: { plan: true, pendingPlan: true } },
    },
  });

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const sub = tenant.subscription;
  if (!sub || !sub.razorpaySubscriptionId) {
    throw new HttpError(
      400,
      "No active recurring autopay subscription found to cancel.",
      "NO_ACTIVE_MANDATE",
    );
  }

  if (sub.autopayStatus === AUTOPAY.CANCELLED) {
    throw new HttpError(400, "Autopay is already cancelled.", "ALREADY_CANCELLED");
  }

  if (!LIVE_MANDATE_STATES.has(sub.autopayStatus)) {
    throw new HttpError(
      400,
      "No active recurring autopay subscription found to cancel.",
      "NO_ACTIVE_MANDATE",
    );
  }

  // Only a running (ENABLED) mandate can be cancelled at cycle end. An
  // immediate request cancels it now, and also upgrades a cycle-end cancel
  // that is already queued. Access is not affected either way: it follows
  // planPeriodEnd.
  const atCycleEnd = sub.autopayStatus === AUTOPAY.ENABLED && !immediate;

  try {
    await prisma.$transaction(async (tx) => {
      const queued = await queueMandateCancels(tx, tenantId, {
        scope: "PLAN",
        atCycleEnd,
        reason: reason || "TENANT_CANCELLED_AUTOPAY",
      });

      // Nothing queued means a cancellation for this mandate is already
      // queued or done.
      if (!queued || queued.length === 0) {
        throw new HttpError(
          409,
          "Autopay cancellation is already in progress.",
          "ALREADY_CANCELLING",
        );
      }

      await tx.tenantSubscription.update({
        where: { tenantId },
        data: {
          cancelRequestedAt: now,
          cancellationReason: reason || "User requested cancellation",
        },
      });
    });
  } catch (err) {
    // Two simultaneous requests can both try to create the cancel task.
    if (err?.code === "P2002") {
      throw new HttpError(
        409,
        "Autopay cancellation is already in progress.",
        "ALREADY_CANCELLING",
      );
    }
    throw err;
  }

  // Run the worker without blocking the response.
  kickCancelWorker();

  const planName = sub.plan?.name || sub.currentPlan || "Plan";
  const periodEndFormatted = sub.planPeriodEnd
    ? new Date(sub.planPeriodEnd).toLocaleDateString("en-IN")
    : "end of current cycle";

  if (tenant.email) {
    sendCancellationConfirmedEmail(tenant.email, {
      tenantName: tenant.tenantName || tenant.email,
      planName,
      accessUntil: periodEndFormatted,
    }).catch((err) =>
      logger.warn("Non-fatal cancel confirmation email error", {
        error: describeError(err),
      }),
    );
  }

  sendAdminAlert("cancel admin alert email", (to) =>
    sendCancellationAdminAlertEmail(to, {
      tenantName: tenant.tenantName || tenant.email,
      tenantEmail: tenant.email,
      planName,
      reason: reason || "Not specified",
      periodEnd: periodEndFormatted,
    }),
  );

  await safely("Cancel audit log", () =>
    logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || tenant.tenantName || tenant.email,
      action: "PLAN_CANCELLED",
      module: "BILLING",
      targetId: sub.planId,
      targetRef: planName,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        reason: reason || null,
        cycleEnd: sub.planPeriodEnd,
        atCycleEnd,
        immediate: !atCycleEnd,
        razorpaySubscriptionId: sub.razorpaySubscriptionId,
      },
    }),
  );

  await safely("Cancel notification", () =>
    createSuperAdminNotification({
      type: "subscription_cancelled",
      title: "Autopay Cancellation Requested",
      message: `${tenant.tenantName || tenant.email} requested ${atCycleEnd ? "autopay cancellation" : "immediate autopay cancellation"} for ${planName} (active until ${periodEndFormatted}).`,
      tenantId,
      metadata: {
        planId: sub.planId,
        planName,
        reason,
        planPeriodEnd: sub.planPeriodEnd,
      },
    }),
  );

  return {
    success: true,
    pending: true,
    message: atCycleEnd
      ? `Autopay cancellation requested. Your access remains active until ${periodEndFormatted}.`
      : `Autopay is being cancelled now. Your access remains active until ${periodEndFormatted}, and you can switch plans once the cancellation is confirmed.`,
    immediate: !atCycleEnd,
    accessUntil: sub.planPeriodEnd,
  };
}

/**
 * POST /tenant/billing/pause
 *
 * Asks Razorpay to pause a running mandate. autopayStatus is written only by
 * the Razorpay webhook, so this returns "requested" and the status changes
 * when the webhook confirms.
 */
export async function pauseSubscriptionService(tenantId, meta = {}) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const sub = tenant.subscription;
  if (!sub?.razorpaySubscriptionId) {
    throw new HttpError(400, "No recurring autopay mandate found", "NO_MANDATE");
  }

  if (sub.autopayStatus === AUTOPAY.PAUSED) {
    throw new HttpError(400, "Autopay is already paused", "ALREADY_PAUSED");
  }

  // Razorpay can only pause a mandate that is active.
  if (sub.autopayStatus !== AUTOPAY.ENABLED) {
    throw new HttpError(
      400,
      "Autopay can only be paused while it is active.",
      "MANDATE_NOT_ACTIVE",
    );
  }

  try {
    await razorpay.subscriptions.pause(sub.razorpaySubscriptionId, {
      pause_at: "now",
    });
  } catch (err) {
    logger.error("Razorpay pause call failed", { error: describeError(err) });
    throw new HttpError(
      502,
      "We could not pause autopay with the payment provider. Please try again.",
      "GATEWAY_ERROR",
    );
  }

  await safely("Pause audit log", () =>
    logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || tenant.tenantName || tenant.email,
      action: "AUTOPAY_STATUS_CHANGED",
      module: "BILLING",
      targetRef: sub.razorpaySubscriptionId,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: { requested: "PAUSED", confirmed: false },
    }),
  );

  return {
    success: true,
    pending: true,
    message: "Pause requested. Autopay will show as paused once the payment provider confirms.",
  };
}

/**
 * POST /tenant/billing/resume
 *
 * Asks Razorpay to resume a paused mandate. The status changes when the
 * webhook confirms.
 */
export async function resumeSubscriptionService(tenantId, meta = {}) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });

  if (!tenant) throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");

  const sub = tenant.subscription;
  if (!sub?.razorpaySubscriptionId) {
    throw new HttpError(400, "No recurring autopay mandate found", "NO_MANDATE");
  }

  if (sub.autopayStatus !== AUTOPAY.PAUSED) {
    throw new HttpError(400, "Autopay is not currently paused", "NOT_PAUSED");
  }

  try {
    await razorpay.subscriptions.resume(sub.razorpaySubscriptionId, {
      resume_at: "now",
    });
  } catch (err) {
    logger.error("Razorpay resume call failed", { error: describeError(err) });
    throw new HttpError(
      502,
      "We could not resume autopay with the payment provider. Please try again.",
      "GATEWAY_ERROR",
    );
  }

  await safely("Resume audit log", () =>
    logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || tenant.tenantName || tenant.email,
      action: "AUTOPAY_STATUS_CHANGED",
      module: "BILLING",
      targetRef: sub.razorpaySubscriptionId,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: { requested: "ENABLED", confirmed: false },
    }),
  );

  return {
    success: true,
    pending: true,
    message: "Resume requested. Autopay will show as active once the payment provider confirms.",
  };
}
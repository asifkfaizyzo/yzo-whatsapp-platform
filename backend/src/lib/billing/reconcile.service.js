// backend/src/lib/billing/reconcile.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import razorpay from "../../config/razorpay.js";
import logger from "../../config/logger.js";
import { fulfillPayment } from "../fulfillment/fulfillment.service.js";
import { applyPaymentStatus, PAYMENT_STATUS } from "../access/index.js";

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const STALE_AFTER_MS = 30 * MIN; // leave fresh checkouts alone
const FAIL_AFTER_MS = 1 * DAY; // unpaid after a day -> FAILED
const SCAN_WINDOW_MS = 14 * DAY; // older rows are left for manual review
const PAGE_SIZE = 50;
const MAX_PAGES = 10; // up to 500 payments per run

/**
 * Scans stale CREATED or PENDING payments against Razorpay and expires
 * abandoned checkout intents.
 */
export async function reconcilePendingMoney({ now = new Date() } = {}) {
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS);
  const failBefore = new Date(now.getTime() - FAIL_AFTER_MS);
  const windowStart = new Date(now.getTime() - SCAN_WINDOW_MS);
  const openStatuses = [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING];

  logger.info("Starting billing reconcile pass...");

  const where = {
    status: { in: openStatuses },
    createdAt: { lt: staleBefore, gte: windowStart },
    razorpayOrderId: { not: null },
  };

  let scanned = 0;
  let reconciled = 0;
  let failedPayments = 0;
  let errors = 0;
  let cursor = null;

  // 1. Reconcile stale pending payments, oldest first
  for (let page = 0; page < MAX_PAGES; page++) {
    const rows = await prisma.payment.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (rows.length === 0) break;
    cursor = rows[rows.length - 1].id;

    for (const payment of rows) {
      scanned++;
      try {
        const rzpOrder = await razorpay.orders.fetch(payment.razorpayOrderId);
        if (rzpOrder && rzpOrder.status === "paid") {
          const orderPayments = await razorpay.orders.fetchPayments(
            payment.razorpayOrderId,
          );
          const captured = orderPayments?.items?.find(
            (p) => p.status === "captured",
          );

          if (captured) {
            logger.info("Reconcile found captured payment for order", {
              paymentId: payment.id,
              orderId: payment.razorpayOrderId,
              capturedId: captured.id,
            });

            await fulfillPayment({
              tenantId: payment.tenantId,
              intentId: payment.intentId,
              razorpayPaymentId: captured.id,
              razorpayOrderId: payment.razorpayOrderId,
              paymentMethod: captured.method,
              amountPaise: Number(captured.amount),
              currency: captured.currency || "INR",
              paidAt: captured.created_at
                ? new Date(captured.created_at * 1000)
                : new Date(),
              source: "ONLINE",
              meta: { actorType: "SYSTEM", actorName: "Reconcile Worker" },
            });
            reconciled++;
            continue;
          }
        }

        // Not paid and older than a day: mark failed
        if (payment.createdAt < failBefore) {
          await prisma.$transaction(async (tx) => {
            await applyPaymentStatus(tx, payment.id, PAYMENT_STATUS.FAILED, {
              strict: false,
              data: { failureReason: "Payment intent expired without capture" },
            });
          });
          failedPayments++;
        }
      } catch (err) {
        errors++;
        logger.warn("Reconcile error checking order", {
          paymentId: payment.id,
          orderId: payment.razorpayOrderId,
          error: err?.message,
        });
      }
    }

    if (rows.length < PAGE_SIZE) break;
  }

  // Rows older than the scan window that are still open need a human look
  const olderThanWindow = await prisma.payment.count({
    where: {
      status: { in: openStatuses },
      createdAt: { lt: windowStart },
      razorpayOrderId: { not: null },
    },
  });
  if (olderThanWindow > 0) {
    logger.warn("Reconcile: open payments older than scan window need review", {
      count: olderThanWindow,
    });
  }

  // 2. Expire abandoned intents
  const expiredIntents = await prisma.subscriptionIntent.updateMany({
    where: { status: "PENDING", expiresAt: { lt: now } },
    data: { status: "EXPIRED" },
  });

  logger.info("Billing reconcile pass complete", {
    scanned,
    reconciledCount: reconciled,
    failedPayments,
    errors,
    olderThanWindow,
    expiredIntentsCount: expiredIntents.count,
  });

  return {
    scanned,
    reconciledPayments: reconciled,
    failedPayments,
    errors,
    olderThanWindow,
    expiredIntents: expiredIntents.count,
  };
}
// backend/src/lib/billing/reconcile.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import razorpay from "../../config/razorpay.js";
import logger from "../../config/logger.js";
import { fulfillPayment } from "../fulfillment/fulfillment.service.js";
import { applyPaymentStatus, PAYMENT_STATUS } from "../access/index.js";

/**
 * Scans stale CREATED or PENDING payments against Razorpay and expires abandoned checkout intents.
 */
export async function reconcilePendingMoney() {
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  logger.info("Starting billing reconcile pass...");

  // 1. Reconcile Stale Pending Payments
  const pendingPayments = await prisma.payment.findMany({
    where: {
      status: { in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING] },
      createdAt: { lt: thirtyMinutesAgo },
      razorpayOrderId: { not: null },
    },
    take: 50,
  });

  for (const payment of pendingPayments) {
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
          continue;
        }
      }

      // If order is older than 24 hours and not paid, mark failed
      if (payment.createdAt < oneDayAgo) {
        await prisma.$transaction(async (tx) => {
          await applyPaymentStatus(tx, payment.id, PAYMENT_STATUS.FAILED, {
            strict: false,
            data: { failureReason: "Payment intent expired without capture" },
          });
        });
      }
    } catch (err) {
      logger.warn("Reconcile error checking order", {
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        error: err?.message,
      });
    }
  }

  // 2. Expire Abandoned Intents
  const expiredIntents = await prisma.subscriptionIntent.updateMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: new Date() },
    },
    data: {
      status: "EXPIRED",
    },
  });

  logger.info("Billing reconcile pass complete", {
    reconciledCount: pendingPayments.length,
    expiredIntentsCount: expiredIntents.count,
  });

  return {
    reconciledPayments: pendingPayments.length,
    expiredIntents: expiredIntents.count,
  };
}

// backend/src/lib/access/writers/payment.writer.js (do not remove this comment)

import { AXIS, PAYMENT_STATUS } from "../access.constants.js";
import { canTransition, assertTransition } from "../transitions.js";
import { assertInTx, lockPayment, notFound, invalidArg } from "./writer.shared.js";

// Only these columns may ride along with a status change.
const ALLOWED_DATA = [
  "paymentMethod", "failureCode", "failureReason",
  "paidAt", "refundedAt", "refundedAmount", "razorpayPaymentId",
];

/**
 * The only function that writes Payment.status (Razorpay webhooks / reconcile job).
 * strict=false turns stale or out-of-order events into { applied: false }.
 */
export async function applyPaymentStatus(tx, paymentId, to, { strict = false, data = {} } = {}) {
  assertInTx(tx);
  if (!Object.values(PAYMENT_STATUS).includes(to)) throw invalidArg(`Unknown payment status: ${to}`);

  await lockPayment(tx, paymentId);
  const cur = await tx.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, status: true },
  });
  if (!cur) throw notFound("Payment");

  // Same status: allow re-saving refund totals on repeated partial refunds only.
  if (cur.status === to && to !== PAYMENT_STATUS.PARTIALLY_REFUNDED) {
    return { applied: false, reason: "NO_CHANGE", from: cur.status };
  }
  if (!canTransition(AXIS.PAYMENT, cur.status, to)) {
    if (strict) assertTransition(AXIS.PAYMENT, cur.status, to); // throws
    return { applied: false, reason: "ILLEGAL_TRANSITION", from: cur.status };
  }

  const extra = {};
  for (const k of ALLOWED_DATA) if (data[k] !== undefined) extra[k] = data[k];

  const payment = await tx.payment.update({
    where: { id: paymentId },
    data: { status: to, ...extra },
  });
  return { applied: true, from: cur.status, to, payment };
}
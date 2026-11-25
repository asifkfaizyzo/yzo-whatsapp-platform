// backend/src/lib/access/mandateCancel.queue.js (do not remove this comment)

import { AUTOPAY, ADDON_STATUS } from "./access.constants.js";
import { assertInTx } from "./writers/writer.shared.js";

// A mandate still exists at Razorpay in any of these AutoPay states.
const LIVE = [AUTOPAY.PENDING, AUTOPAY.ENABLED, AUTOPAY.PAUSED, AUTOPAY.FAILED];

async function enqueue(tx, { tenantId, razorpaySubscriptionId, tenantAddOnId = null, atCycleEnd, reason }) {
  const existing = await tx.razorpayCancelTask.findUnique({ where: { razorpaySubscriptionId } });

  if (!existing) {
    await tx.razorpayCancelTask.create({
      data: {
        tenantId, razorpaySubscriptionId, tenantAddOnId, atCycleEnd, reason,
        status: "PENDING", attempts: 0, nextAttemptAt: new Date(),
      },
    });
    return true;
  }

  // Already cancelled for good, or already queued at least as strictly: nothing to do.
  const upgradeToImmediate = existing.atCycleEnd && !atCycleEnd;
  if (existing.status === "DONE" && !upgradeToImmediate) return false;
  if (existing.status === "PENDING" && !upgradeToImmediate) return false;

  // GAVE_UP, or a cycle-end request that now has to be immediate: queue it again.
  await tx.razorpayCancelTask.update({
    where: { razorpaySubscriptionId },
    data: {
      status: "PENDING",
      attempts: 0,
      lastError: null,
      completedAt: null,
      nextAttemptAt: new Date(),
      atCycleEnd: existing.atCycleEnd && atCycleEnd,
    },
  });
  return true;
}

/**
 * scope: "ALL" | "PLAN" | "ADDONS"
 * Returns the mandates that were queued (empty when there is nothing live).
 */
export async function queueMandateCancels(tx, tenantId, { scope = "ALL", atCycleEnd = false, reason }) {
  assertInTx(tx);
  const queued = [];

  if (scope === "ALL" || scope === "PLAN") {
    const sub = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { razorpaySubscriptionId: true, autopayStatus: true },
    });
    if (sub?.razorpaySubscriptionId && LIVE.includes(sub.autopayStatus)) {
      if (await enqueue(tx, { tenantId, razorpaySubscriptionId: sub.razorpaySubscriptionId, atCycleEnd, reason })) {
        queued.push({ kind: "PLAN", razorpaySubscriptionId: sub.razorpaySubscriptionId, atCycleEnd });
      }
    }
  }

  if (scope === "ALL" || scope === "ADDONS") {
    const addOns = await tx.tenantAddOn.findMany({
      where: {
        tenantId,
        status: ADDON_STATUS.ACTIVE,
        razorpaySubscriptionId: { not: null },
        autopayStatus: { in: LIVE },
      },
      select: { id: true, razorpaySubscriptionId: true },
    });
    for (const a of addOns) {
      if (await enqueue(tx, {
        tenantId, razorpaySubscriptionId: a.razorpaySubscriptionId,
        tenantAddOnId: a.id, atCycleEnd, reason,
      })) {
        queued.push({ kind: "ADDON", tenantAddOnId: a.id, razorpaySubscriptionId: a.razorpaySubscriptionId, atCycleEnd });
      }
    }
  }
  return queued;
}
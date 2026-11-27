// backend/src/lib/razorpayCancel.service.js (do not remove this comment)
import prisma from "../config/prisma.js";
import razorpay from "../config/razorpay.js";
import logger from "../config/logger.js";
import { createSuperAdminNotification } from "../modules/superadmin-notifications/superadminNotification.service.js";

/**
 * Executes the Razorpay mandate cancels queued in RazorpayCancelTask (see lib/access/mandateCancel.queue.js).
 *
 * - Retry-capable: a failed attempt is rescheduled with a growing delay; after MAX_ATTEMPTS the task is
 *   marked GAVE_UP and the SuperAdmin is notified.
 * - Safe to run from several places at once: a task is claimed with a short lease before work starts.
 * - Never touches AutoPay status. That changes only when Razorpay's webhook confirms the cancel.
 */

const MAX_ATTEMPTS = 8;
const LEASE_MS = 2 * 60 * 1000;
const BACKOFF_MINUTES = [1, 5, 15, 60, 180, 360, 720];
const TERMINAL_STATUSES = ["cancelled", "completed", "expired"];

const describeError = (err) =>
  err?.error?.description || err?.message || "Unknown Razorpay error";

const isNotFound = (err) =>
  err?.statusCode === 404 || /does not exist|not found/i.test(describeError(err));

const isClientError = (err) =>
  Number(err?.statusCode) >= 400 && Number(err?.statusCode) < 500;

async function claimTask(taskId, now) {
  const claimed = await prisma.razorpayCancelTask.updateMany({
    where: { id: taskId, status: "PENDING", nextAttemptAt: { lte: now } },
    data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
  });
  return claimed.count === 1;
}

/** Talks to Razorpay. Returns { note? } when there is nothing left to cancel; throws on failure. */
async function cancelAtRazorpay(task) {
  const id = task.razorpaySubscriptionId;

  let remote;
  try {
    remote = await razorpay.subscriptions.fetch(id);
  } catch (err) {
    if (isNotFound(err)) {
      logger.warn("Razorpay cancel task: subscription not found at Razorpay", {
        taskId: task.id,
        razorpaySubscriptionId: id,
      });
      return { note: "Subscription not found at Razorpay" };
    }
    throw err;
  }

  if (TERMINAL_STATUSES.includes(remote?.status)) {
    return { note: `Already ${remote.status} at Razorpay` };
  }

  try {
    await razorpay.subscriptions.cancel(id, Boolean(task.atCycleEnd));
    return {};
  } catch (err) {
    // Razorpay can refuse a cycle-end cancel (for example when no billing cycle has started yet).
    // The mandate must still stop, so fall back to an immediate cancel.
    if (task.atCycleEnd && isClientError(err)) {
      await razorpay.subscriptions.cancel(id, false);
      return { note: "Cancelled immediately (cycle-end cancel was refused)" };
    }
    throw err;
  }
}

async function markDone(task, note, now) {
  await prisma.razorpayCancelTask.update({
    where: { id: task.id },
    data: {
      status: "DONE",
      attempts: task.attempts + 1,
      lastError: note || null,
      completedAt: now,
    },
  });
}

async function markFailed(task, message, now) {
  const attempts = task.attempts + 1;

  if (attempts >= MAX_ATTEMPTS) {
    await prisma.razorpayCancelTask.update({
      where: { id: task.id },
      data: { status: "GAVE_UP", attempts, lastError: message.slice(0, 500) },
    });
    logger.error("Razorpay cancel task gave up", {
      taskId: task.id,
      tenantId: task.tenantId,
      razorpaySubscriptionId: task.razorpaySubscriptionId,
      error: message,
    });
    try {
      await createSuperAdminNotification({
        type: "razorpay_cancel_failed",
        title: "Razorpay mandate could not be cancelled",
        message: `Cancelling Razorpay subscription ${task.razorpaySubscriptionId} failed ${attempts} times. Cancel it manually in the Razorpay dashboard. Last error: ${message}`,
        tenantId: task.tenantId,
        metadata: {
          taskId: task.id,
          razorpaySubscriptionId: task.razorpaySubscriptionId,
          reason: task.reason,
        },
      });
    } catch (notifyErr) {
      logger.warn("Could not notify SuperAdmin about a failed cancel task", {
        taskId: task.id,
        error: notifyErr?.message,
      });
    }
    return "GAVE_UP";
  }

  const delayMinutes =
    BACKOFF_MINUTES[Math.min(attempts - 1, BACKOFF_MINUTES.length - 1)];
  await prisma.razorpayCancelTask.update({
    where: { id: task.id },
    data: {
      attempts,
      lastError: message.slice(0, 500),
      nextAttemptAt: new Date(now.getTime() + delayMinutes * 60 * 1000),
    },
  });
  logger.warn("Razorpay cancel task failed, will retry", {
    taskId: task.id,
    attempts,
    retryInMinutes: delayMinutes,
    error: message,
  });
  return "RETRY";
}

/**
 * Runs one task if it is due and nobody else is working on it.
 * Returns { skipped: true } or { status: "DONE" | "RETRY" | "GAVE_UP" }.
 */
export async function processCancelTask(taskId, now = new Date()) {
  if (!(await claimTask(taskId, now))) return { skipped: true };

  const task = await prisma.razorpayCancelTask.findUnique({
    where: { id: taskId },
  });
  if (!task || task.status !== "PENDING") return { skipped: true };

  try {
    const result = await cancelAtRazorpay(task);
    await markDone(task, result.note, now);
    return { status: "DONE" };
  } catch (err) {
    // The mandate may have reached a final state while we were trying.
    try {
      const remote = await razorpay.subscriptions.fetch(
        task.razorpaySubscriptionId,
      );
      if (TERMINAL_STATUSES.includes(remote?.status)) {
        await markDone(task, `Already ${remote.status} at Razorpay`, now);
        return { status: "DONE" };
      }
    } catch {
      // ignore: fall through to the failure path
    }
    const status = await markFailed(task, describeError(err), now);
    return { status };
  }
}

/**
 * Runs every due task (oldest first). Pass tenantId to limit it to one tenant.
 * This is also what the B8 retry job will call.
 */
export async function processDueCancelTasks({ limit = 50, tenantId = null } = {}) {
  const now = new Date();
  const due = await prisma.razorpayCancelTask.findMany({
    where: {
      status: "PENDING",
      nextAttemptAt: { lte: now },
      ...(tenantId ? { tenantId } : {}),
    },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { id: true },
  });

  const summary = { found: due.length, done: 0, retry: 0, gaveUp: 0, skipped: 0 };
  for (const { id } of due) {
    const res = await processCancelTask(id, new Date());
    if (res.skipped) summary.skipped += 1;
    else if (res.status === "DONE") summary.done += 1;
    else if (res.status === "GAVE_UP") summary.gaveUp += 1;
    else summary.retry += 1;
  }
  return summary;
}

let running = false;
let rerun = false;

/**
 * Fire-and-forget: call this right AFTER the transaction that queued cancel tasks has committed.
 * It never throws and never blocks the request. If a run is already in progress it schedules one more pass.
 */
export function kickCancelWorker() {
  if (running) {
    rerun = true;
    return;
  }
  running = true;
  setImmediate(async () => {
    try {
      do {
        rerun = false;
        await processDueCancelTasks();
      } while (rerun);
    } catch (err) {
      logger.error("Cancel worker run failed", { error: err?.message });
    } finally {
      running = false;
    }
  });
}
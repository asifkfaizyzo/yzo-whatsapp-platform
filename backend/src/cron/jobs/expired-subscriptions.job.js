// backend/src/cron/jobs/expired-subscriptions.job.js (do not remove this comment)
import cron from "node-cron";
import prisma from "../../config/prisma.js";
import { ACCOUNT, SUBSCRIPTION, ADDON_STATUS, AUTOPAY, PLAN_SOURCE } from "../../lib/access/access.constants.js";
import { getAccessSettings } from "../../lib/access/settings.js";
import { cascadeBaseExpired } from "../../lib/access/cascade.js";
import { setAddOnStatus } from "../../lib/access/writers/addon.writer.js";
import {
  DAY_MS, addDays, runInTx, lockTenant, lockSubscription, lockAddOn,
} from "../../lib/access/writers/writer.shared.js";
import { kickCancelWorker } from "../../lib/razorpayCancel.service.js";
import { sendSubscriptionExpiredEmail } from "../../modules/email/index.js";

const PAGE_SIZE = 100;
const ADDON_RENEWAL_BUFFER_MS = DAY_MS; // wait for a delayed renewal webhook
const EVER_PAID_STATUSES = ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"];

let running = false;

// Walks a table in id order so rows that stay unchanged are never re-fetched.
async function eachPage({ model, idField, where, select }, fn) {
  let cursor = null;
  for (;;) {
    const rows = await prisma[model].findMany({
      where: cursor ? { AND: [where, { [idField]: { gt: cursor } }] } : where,
      select: { ...select, [idField]: true },
      orderBy: { [idField]: "asc" },
      take: PAGE_SIZE,
    });
    if (rows.length === 0) return;
    cursor = rows[rows.length - 1][idField];
    for (const row of rows) await fn(row);
  }
}

// Trial that never paid -> trial retention. Everything else -> paid retention.
async function retentionDaysFor(db, tenantId, planSource, settings) {
  if (planSource !== PLAN_SOURCE.TRIAL) return settings.paidRetentionDays;
  const paid = await db.payment.count({
    where: { tenantId, status: { in: EVER_PAID_STATUSES } },
  });
  return paid > 0 ? settings.paidRetentionDays : settings.trialRetentionDays;
}

const liveTenantOnly = (tenant) =>
  Boolean(tenant) && !tenant.deletedAt && tenant.accountStatus === ACCOUNT.ACTIVE;

// ── Step 1: persist EXPIRED for TRIALING / ACTIVE subscriptions past their dates ──
async function expireOne(tenantId, now, settings) {
  const result = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { accountStatus: true, deletedAt: true, email: true, tenantName: true },
    });
    if (!liveTenantOnly(tenant)) return { skipped: true };

    // Re-evaluates the dates under the subscription lock; not-yet-due is a no-op.
    const expired = await cascadeBaseExpired(tx, tenantId, now);
    if (!expired.changed) return { skipped: true };

    const retentionDays = await retentionDaysFor(tx, tenantId, expired.subscription.planSource, settings);
    const current = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { dataDeletionDate: true },
    });
    let deletionDate = current?.dataDeletionDate ?? null;
    if (!deletionDate) {
      deletionDate = addDays(now, retentionDays);
      await tx.tenantSubscription.update({ where: { tenantId }, data: { dataDeletionDate: deletionDate } });
    }

    return {
      expired: true,
      tenant,
      subscription: expired.subscription,
      retentionDays,
      kick: Boolean(expired.postCommit?.kickCancelWorker),
    };
  });

  if (!result.expired) return false;

  if (result.kick) {
    try { kickCancelWorker(); } catch (err) {
      console.error(`[CRON] kickCancelWorker failed: ${err.message}`);
    }
  }
  if (result.tenant.email) {
    try {
      await sendSubscriptionExpiredEmail(result.tenant.email, {
        tenantName: result.tenant.tenantName,
        planName: result.subscription.currentPlan || "Subscription",
        expiredDate: result.subscription.planPeriodEnd,
        retentionDays: result.retentionDays,
      });
    } catch (err) {
      console.error(`[CRON] Expired email failed for tenant ${tenantId}: ${err.message}`);
    }
  }
  return true;
}

async function persistExpiredSubscriptions(now, settings, summary) {
  await eachPage(
    {
      model: "tenantSubscription",
      idField: "tenantId",
      where: {
        subscriptionStatus: { in: [SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE] },
        planPeriodEnd: { lte: now },
        tenant: { accountStatus: ACCOUNT.ACTIVE, deletedAt: null },
      },
      select: {},
    },
    async ({ tenantId }) => {
      try {
        if (await expireOne(tenantId, now, settings)) summary.expired++;
      } catch (err) {
        summary.failed++;
        console.error(`[CRON] Could not expire subscription for tenant ${tenantId}: ${err.message}`);
      }
    },
  );
}

// ── Step 2: add-ons past their end date ──
async function expireAddOns(now, summary) {
  const bufferCut = new Date(now.getTime() - ADDON_RENEWAL_BUFFER_MS);

  const isDue = (a) => {
    if (a.status !== ADDON_STATUS.ACTIVE || !a.expiresAt || a.expiresAt > now) return false;
    // A live mandate renews by webhook; give it a day before treating it as lapsed.
    if (a.autopayStatus === AUTOPAY.ENABLED && a.expiresAt > bufferCut) return false;
    return true;
  };

  await eachPage(
    {
      model: "tenantAddOn",
      idField: "id",
      where: { status: ADDON_STATUS.ACTIVE, expiresAt: { not: null, lte: now } },
      select: { tenantId: true, status: true, expiresAt: true, autopayStatus: true },
    },
    async (row) => {
      if (!isDue(row)) return;
      try {
        const applied = await runInTx(async (tx) => {
          await lockTenant(tx, row.tenantId);
          await lockAddOn(tx, row.id);
          const fresh = await tx.tenantAddOn.findUnique({
            where: { id: row.id },
            select: { status: true, expiresAt: true, autopayStatus: true },
          });
          if (!fresh || !isDue(fresh)) return false; // renewed while we were looking
          const r = await setAddOnStatus(tx, row.id, ADDON_STATUS.EXPIRED, { strict: false }, now);
          return r.applied;
        });
        if (applied) summary.addOnsExpired++;
      } catch (err) {
        summary.failed++;
        console.error(`[CRON] Could not expire add-on ${row.id}: ${err.message}`);
      }
    },
  );
}

// ── Step 3: EXPIRED rows with no purge date (unblocked after expiring, or legacy) ──
async function stampMissingRetentionDates(now, settings, summary) {
  await eachPage(
    {
      model: "tenantSubscription",
      idField: "tenantId",
      where: {
        subscriptionStatus: SUBSCRIPTION.EXPIRED,
        dataDeletionDate: null,
        tenant: { accountStatus: ACCOUNT.ACTIVE, deletedAt: null },
      },
      select: {},
    },
    async ({ tenantId }) => {
      try {
        const stamped = await runInTx(async (tx) => {
          await lockTenant(tx, tenantId);
          const tenant = await tx.tenant.findUnique({
            where: { id: tenantId },
            select: { accountStatus: true, deletedAt: true },
          });
          if (!liveTenantOnly(tenant)) return false;
          await lockSubscription(tx, tenantId);
          const sub = await tx.tenantSubscription.findUnique({
            where: { tenantId },
            select: { subscriptionStatus: true, dataDeletionDate: true, planSource: true },
          });
          if (!sub || sub.subscriptionStatus !== SUBSCRIPTION.EXPIRED || sub.dataDeletionDate) return false;
          const days = await retentionDaysFor(tx, tenantId, sub.planSource, settings);
          await tx.tenantSubscription.update({
            where: { tenantId },
            data: { dataDeletionDate: addDays(now, days) },
          });
          return true;
        });
        if (stamped) summary.retentionDatesSet++;
      } catch (err) {
        summary.failed++;
        console.error(`[CRON] Could not set retention date for tenant ${tenantId}: ${err.message}`);
      }
    },
  );
}

/**
 * Daily aging job (00:05 UTC). Never throws; returns a summary.
 *  1. Persist EXPIRED by date (and queue add-on cycle-end cancels).
 *  2. Expire add-ons past their end date.
 *  3. Stamp a purge date on EXPIRED rows that have none.
 * Blocked and deleted accounts are skipped; the first run after an unblock picks them up.
 */
export const checkExpiredSubscriptions = async ({ now = new Date() } = {}) => {
  const summary = { expired: 0, addOnsExpired: 0, retentionDatesSet: 0, failed: 0 };
  console.log("[CRON] Subscription aging started.");

  let settings;
  try {
    settings = await getAccessSettings({ fresh: true });
  } catch (err) {
    console.error(`[CRON] Subscription aging aborted, settings unavailable: ${err.message}`);
    summary.failed++;
    return summary;
  }

  const steps = [
    ["expire subscriptions", () => persistExpiredSubscriptions(now, settings, summary)],
    ["expire add-ons", () => expireAddOns(now, summary)],
    ["stamp retention dates", () => stampMissingRetentionDates(now, settings, summary)],
  ];
  for (const [label, run] of steps) {
    try {
      await run();
    } catch (err) {
      summary.failed++;
      console.error(`[CRON] Step "${label}" failed: ${err.message}`);
    }
  }

  console.log(
    `[CRON] Subscription aging done: ${summary.expired} expired, ${summary.addOnsExpired} add-ons expired, ` +
      `${summary.retentionDatesSet} retention dates set, ${summary.failed} failed.`,
  );
  return summary;
};

export function startExpiredSubscriptionsJob() {
  return cron.schedule(
    "5 0 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await checkExpiredSubscriptions();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
}

export default checkExpiredSubscriptions;
// backend/src/cron/jobs/expiry-reminders.job.js (do not remove this comment)
import cron from "node-cron";
import prisma from "../../config/prisma.js";
import { ACCOUNT, SUBSCRIPTION, AUTOPAY } from "../../lib/access/access.constants.js";
import { getAccessSettings } from "../../lib/access/settings.js";
import { DAY_MS, runInTx } from "../../lib/access/writers/writer.shared.js";
import {
  sendExpiryReminderEmail,
  sendTrialExpiringEmail,
  sendGracePeriodStartedEmail,
  sendGracePeriodEndingEmail,
} from "../../modules/email/index.js";

// expiryReminder only knows these offsets (see TEMPLATE_TO_DAYS in email/index.js).
const PAID_REMINDER_DAYS = [15, 7, 3, 1];
const TRIAL_REMINDER_DAYS = [3, 1];
const GRACE_REMINDER_DAYS = [2, 1];
const AUTOPAY_GRACE_DELAY_MS = DAY_MS; // let a delayed renewal charge land first

let running = false;

const startOfUtcDay = (d) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// UTC calendar day that is `daysAhead` days after today.
const dayWindow = (now, daysAhead) => {
  const start = new Date(startOfUtcDay(now).getTime() + daysAhead * DAY_MS);
  return { gte: start, lt: new Date(start.getTime() + DAY_MS) };
};

const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

const SUB_SELECT = {
  tenantId: true,
  currentPlan: true,
  planPeriodEnd: true,
  graceEndsAt: true,
  autopayStatus: true,
  plan: { select: { name: true } },
  tenant: { select: { email: true, tenantName: true } },
};

// Blocked and deleted accounts never get reminders.
const LIVE_TENANT = { accountStatus: ACCOUNT.ACTIVE, deletedAt: null };

const planNameOf = (sub, fallback) => sub.plan?.name || sub.currentPlan || fallback;

// One row per (tenant, reminderType). The advisory lock makes check-and-create atomic
// even if two processes run the job.
async function claim(tenantId, reminderType) {
  return runInTx(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reminder:${tenantId}:${reminderType}`}))`;
    const existing = await tx.subscriptionReminder.findFirst({
      where: { tenantId, reminderType },
      select: { id: true },
    });
    if (existing) return null;
    return tx.subscriptionReminder.create({ data: { tenantId, reminderType }, select: { id: true } });
  });
}

const release = (id) => prisma.subscriptionReminder.delete({ where: { id } }).catch(() => {});

async function deliver(sub, reminderType, send, bucket, stats) {
  const email = sub.tenant?.email;
  if (!email) {
    stats.skipped++;
    return;
  }
  let claimed = null;
  try {
    claimed = await claim(sub.tenantId, reminderType);
    if (!claimed) {
      stats.duplicate++;
      return;
    }
    await send(email);
    stats.sent[bucket] = (stats.sent[bucket] || 0) + 1;
  } catch (err) {
    // One failed send must not stop the rest; free the claim so tomorrow can retry.
    stats.failed++;
    if (claimed) await release(claimed.id);
    console.error(`[CRON] Reminder ${reminderType} failed for tenant ${sub.tenantId}: ${err.message}`);
  }
}

async function runGroup({ bucket, where, filter, keyFor, sendFor }, stats) {
  const subs = await prisma.tenantSubscription.findMany({
    where: { tenant: LIVE_TENANT, ...where },
    select: SUB_SELECT,
  });
  for (const sub of subs) {
    if (filter && !filter(sub)) {
      stats.skipped++;
      continue;
    }
    await deliver(sub, keyFor(sub), (email) => sendFor(sub, email), bucket, stats);
  }
}

/**
 * Daily reminders (08:00 UTC). Never throws; returns { sent, duplicate, skipped, failed }.
 *  - Paid ACTIVE periods ending in 15 / 7 / 3 / 1 days (skipped when AutoPay is ENABLED)
 *  - TRIALING trials ending in 3 / 1 days
 *  - In grace: "grace started" once per period, "grace ending" at 2 / 1 days
 */
export const processExpiryReminders = async ({ now = new Date() } = {}) => {
  const stats = { sent: {}, duplicate: 0, skipped: 0, failed: 0 };
  console.log("[CRON] Expiry reminders started.");

  let settings;
  try {
    settings = await getAccessSettings({ fresh: true });
  } catch (err) {
    console.error(`[CRON] Expiry reminders aborted, settings unavailable: ${err.message}`);
    stats.failed++;
    return stats;
  }

  const groups = [];

  for (const days of PAID_REMINDER_DAYS) {
    groups.push({
      bucket: "expiry",
      where: { subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: dayWindow(now, days) },
      filter: (sub) => sub.autopayStatus !== AUTOPAY.ENABLED,
      keyFor: (sub) => `EXPIRY_${days}D:${dayKey(sub.planPeriodEnd)}`,
      sendFor: (sub, email) =>
        sendExpiryReminderEmail(email, `expiry_reminder_${days}`, null, {
          tenantName: sub.tenant.tenantName,
          planName: planNameOf(sub, "Active Plan"),
          expiryDate: sub.planPeriodEnd,
        }),
    });
  }

  for (const days of TRIAL_REMINDER_DAYS) {
    groups.push({
      bucket: "trial",
      where: { subscriptionStatus: SUBSCRIPTION.TRIALING, planPeriodEnd: dayWindow(now, days) },
      keyFor: (sub) => `TRIAL_EXPIRY_${days}D:${dayKey(sub.planPeriodEnd)}`,
      sendFor: (sub, email) =>
        sendTrialExpiringEmail(email, {
          tenantName: sub.tenant.tenantName,
          planName: planNameOf(sub, "Free Trial"),
          daysLeft: days,
          trialEndsAt: sub.planPeriodEnd,
          retentionDays: settings.trialRetentionDays,
        }),
    });
  }

  // Grace is derived from dates, so nothing else tells the tenant it has begun.
  groups.push({
    bucket: "graceStarted",
    where: {
      subscriptionStatus: SUBSCRIPTION.ACTIVE,
      planPeriodEnd: { lte: now },
      graceEndsAt: { gt: now },
    },
    filter: (sub) =>
      sub.autopayStatus !== AUTOPAY.ENABLED ||
      sub.planPeriodEnd.getTime() <= now.getTime() - AUTOPAY_GRACE_DELAY_MS,
    keyFor: (sub) => `GRACE_STARTED:${dayKey(sub.planPeriodEnd)}`,
    sendFor: (sub, email) =>
      sendGracePeriodStartedEmail(email, {
        tenantName: sub.tenant.tenantName,
        planName: planNameOf(sub, "Subscription"),
        graceDays: Math.max(1, Math.round((sub.graceEndsAt - sub.planPeriodEnd) / DAY_MS)),
        gracePeriodEnd: sub.graceEndsAt,
      }),
  });

  for (const days of GRACE_REMINDER_DAYS) {
    groups.push({
      bucket: "graceEnding",
      where: {
        subscriptionStatus: SUBSCRIPTION.ACTIVE,
        planPeriodEnd: { lte: now },
        graceEndsAt: dayWindow(now, days),
      },
      keyFor: (sub) => `GRACE_ENDING_${days}D:${dayKey(sub.graceEndsAt)}`,
      sendFor: (sub, email) =>
        sendGracePeriodEndingEmail(email, {
          tenantName: sub.tenant.tenantName,
          planName: planNameOf(sub, "Subscription"),
          daysLeft: days,
          gracePeriodEnd: sub.graceEndsAt,
        }),
    });
  }

  for (const group of groups) {
    try {
      await runGroup(group, stats);
    } catch (err) {
      stats.failed++;
      console.error(`[CRON] Reminder group "${group.bucket}" failed: ${err.message}`);
    }
  }

  console.log(
    `[CRON] Expiry reminders done: sent ${JSON.stringify(stats.sent)}, ` +
      `${stats.duplicate} already sent, ${stats.skipped} skipped, ${stats.failed} failed.`,
  );
  return stats;
};

export function startExpiryRemindersJob() {
  return cron.schedule(
    "0 8 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await processExpiryReminders();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
}

export default processExpiryReminders;
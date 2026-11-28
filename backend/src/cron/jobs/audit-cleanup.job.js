// backend/src/cron/jobs/audit-cleanup.job.js (do not remove this comment)
import cron from "node-cron";
import prisma from "../../config/prisma.js";
import { getAccessSettings, auditEvent } from "../../lib/access/index.js";

/**
 * Audit cleanup.
 * Deletes NON-billing audit rows older than nonBillingAuditRetentionMonths.
 * Billing rows (module BILLING, or any action below) and SYSTEM_CLEANUP rows
 * are kept forever until the accountant retention decision is made.
 */

export const KEPT_FOREVER_ACTIONS = [
  "SYSTEM_CLEANUP",
  "GST_SETTINGS_UPDATED",
  "PAYMENT_SUCCESS",
  "PAYMENT_FAILED",
  "PAYMENT_REFUNDED",
  "CHARGE_AFTER_BLOCK",
  "PLAN_ACTIVATED",
  "PLAN_CHANGED",
  "PLAN_CANCELLED",
  "PLAN_CREATED",
  "PLAN_UPDATED",
  "PLAN_STATUS_CHANGED",
  "PLANS_REORDERED",
  "PLAN_DELETED",
  "PLAN_ASSIGNED",
  "PLAN_ARCHIVED",
  "PLAN_CHANGE_APPLIED",
  "ADDON_CREATED",
  "ADDON_UPDATED",
  "ADDON_STATUS_CHANGED",
  "ADDON_REORDERED",
  "ADDON_DELETED",
  "ADDON_PURCHASED",
  "ADDON_CANCELLED",
  "TOPUP_PURCHASED",
  "SUBSCRIPTION_POLICY_UPDATED",
  "SUBSCRIPTION_EXTENDED",
  "SUBSCRIPTION_TRIAL_EXTENDED",
  "SUBSCRIPTION_LIMITS_UPDATED",
  "SUBSCRIPTION_GRACE_UPDATED",
  "SUBSCRIPTION_ADDON_GRANTED",
  "SUBSCRIPTION_ADDON_REVOKED",
  "SUBSCRIPTION_BLOCKED",
  "SUBSCRIPTION_UNBLOCKED",
  "TRIAL_STARTED",
  "GRACE_PERIOD_STARTED",
  "AUTOPAY_STATUS_CHANGED",
];

const BATCH_SIZE = 1000;
const MAX_BATCHES = 200;
const DEFAULT_MONTHS = 12;

function monthsAgo(now, months) {
  const d = new Date(now.getTime());
  d.setUTCMonth(d.getUTCMonth() - months);
  return d;
}

export async function cleanupAuditLogs({ now = new Date() } = {}) {
  const result = { deleted: 0, retentionMonths: null, cutoff: null, failed: false };

  try {
    const settings = await getAccessSettings({ fresh: true });
    let months = Number(settings.nonBillingAuditRetentionMonths);
    if (!Number.isInteger(months) || months < 1) months = DEFAULT_MONTHS;

    const cutoff = monthsAgo(now, months);
    result.retentionMonths = months;
    result.cutoff = cutoff;

    const where = {
      createdAt: { lt: cutoff },
      module: { not: "BILLING" },
      action: { notIn: KEPT_FOREVER_ACTIONS },
    };

    for (let i = 0; i < MAX_BATCHES; i++) {
      const rows = await prisma.auditLog.findMany({
        where,
        select: { id: true },
        orderBy: { createdAt: "asc" },
        take: BATCH_SIZE,
      });
      if (rows.length === 0) break;

      const del = await prisma.auditLog.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      result.deleted += del.count;

      if (rows.length < BATCH_SIZE) break;
    }

    if (result.deleted > 0) {
      try {
        await auditEvent({
          action: "SYSTEM_CLEANUP",
          module: "SYSTEM",
          description: `Audit cleanup removed ${result.deleted} non-billing rows older than ${months} months`,
          metadata: {
            deleted: result.deleted,
            retentionMonths: months,
            cutoff: cutoff.toISOString(),
          },
        });
      } catch (err) {
        console.error("[AuditCleanup] could not write summary row:", err.message);
      }
    }

    console.log(
      `[AuditCleanup] deleted ${result.deleted} rows older than ${months} months`,
    );
  } catch (err) {
    result.failed = true;
    console.error("[AuditCleanup] failed:", err.message);
  }

  return result;
}

let running = false;

export function startAuditCleanupJob() {
  // 03:30 UTC (data deletion 02:00, webhook cleanup 03:00, sessions 03:50)
  cron.schedule(
    "30 3 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await cleanupAuditLogs();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log("[AuditCleanup] scheduled 03:30 UTC daily");
}
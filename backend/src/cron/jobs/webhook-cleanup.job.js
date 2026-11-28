// backend/src/cron/jobs/webhook-cleanup.job.js (do not remove this comment)
import cron from "node-cron";
import prisma from "../../config/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Days to keep processed webhook events, per provider. Anything not listed uses the default.
const RETENTION_DAYS = { RAZORPAY: 90 };
const DEFAULT_RETENTION_DAYS = 7;

const BATCH_SIZE = 1000;
const MAX_BATCHES = 200;

async function deleteOlderThan(providerFilter, cutoff) {
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i += 1) {
    const rows = await prisma.webhookEvent.findMany({
      where: {
        provider: providerFilter,
        createdAt: { lt: cutoff },
        processedAt: { lt: cutoff },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: BATCH_SIZE,
    });
    if (rows.length === 0) break;

    const res = await prisma.webhookEvent.deleteMany({
      where: { id: { in: rows.map((r) => r.id) } },
    });
    deleted += res.count;
    if (rows.length < BATCH_SIZE) break;
  }
  return deleted;
}

/** Never throws. Returns { deleted: { <provider|OTHER>: n }, total, failed }. */
export const cleanupWebhookEvents = async (now = new Date()) => {
  const summary = { deleted: {}, total: 0, failed: 0 };
  const listed = Object.keys(RETENTION_DAYS);

  const groups = [
    ...listed.map((provider) => ({
      label: provider,
      filter: provider,
      days: RETENTION_DAYS[provider],
    })),
    { label: "OTHER", filter: { notIn: listed }, days: DEFAULT_RETENTION_DAYS },
  ];

  for (const group of groups) {
    try {
      const cutoff = new Date(now.getTime() - group.days * DAY_MS);
      const count = await deleteOlderThan(group.filter, cutoff);
      summary.deleted[group.label] = count;
      summary.total += count;
    } catch (err) {
      summary.failed += 1;
      console.error(`[WebhookCleanup] ${group.label} cleanup failed:`, err.message);
    }
  }

  console.log(
    `[WebhookCleanup] Removed ${summary.total} webhook events (${JSON.stringify(summary.deleted)}), ${summary.failed} group(s) failed.`,
  );
  return summary;
};

export const startWebhookEventsCleanupJob = () => {
  let running = false;
  cron.schedule(
    "0 3 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await cleanupWebhookEvents(new Date());
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log(
    "[WebhookCleanup] Job scheduled, runs daily at 03:00 UTC (Razorpay 90 days, other providers 7 days)",
  );
};
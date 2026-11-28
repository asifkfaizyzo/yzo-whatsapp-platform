// backend/src/cron/jobs/data-deletion.job.js (do not remove this comment)
import cron from "node-cron";
import fs from "fs/promises";
import path from "path";
import prisma from "../../config/prisma.js";
import { normalizeMediaUrl } from "../../lib/entitlements/storage.service.js";
import {
  ACCOUNT,
  SUBSCRIPTION,
  SYSTEM_ACTOR,
} from "../../lib/access/index.js";
import { DAY_MS } from "../../lib/access/writers/writer.shared.js";
import {
  dayKey,
  dayWindow,
  formatDate,
  eachPage,
  deliverReminder,
} from "../../lib/cronHelpers.js";
import { eraseTenantWorkspaceData } from "../../utils/tenantDeletion.js";
import { deleteTenantService } from "../../modules/superadmin/tenant/sradmin.tenant.write.service.js";
import {
  sendTrialDeletedEmail,
  sendSystemDeletionConfirmation,
  sendDataDeletionWarningEmail,
} from "../../modules/email/index.js";


const SOFT_DELETED_MEDIA_RETENTION_DAYS = 14;
const EVER_PAID_STATUSES = ["CAPTURED", "PARTIALLY_REFUNDED", "REFUNDED"];
const WARN_DAYS = [7, 2];
// A retention window this short is a trial: the "subscription expired" email already carries the notice.
const SHORT_RETENTION_MS = 8 * DAY_MS;
// Leave a tenant alone while the admin request that deleted it may still be erasing.
const ERASE_RETRY_AFTER_MS = 10 * 60 * 1000;

const LIVE_TENANT = { is: { accountStatus: ACCOUNT.ACTIVE, deletedAt: null } };


/**
 * Resolves a stored media URL ("uploads/tenants/..." or "/uploads/tenants/...")
 * to a safe local filesystem path under "uploads/tenants/". Returns null for external URLs.
 */
const resolveLocalMediaPath = (url) => {
  const normalized = normalizeMediaUrl(url);
  if (!normalized.startsWith("uploads/tenants/")) return null;
  return path.resolve(normalized);
};


/**
 * Checks whether any OTHER active (non-deleted) Message, QuickReply, or MediaAsset
 * still references the same normalized URL for this tenant.
 */
const isMediaUrlStillReferenced = async (tenantId, normalizedUrl) => {
  const withLeadingSlash = `/${normalizedUrl}`;
  const variants = [normalizedUrl, withLeadingSlash];


  const [activeMessageCount, quickReplyCount, activeAssetCount] =
    await Promise.all([
      prisma.message.count({
        where: {
          conversation: { tenantId },
          isDeleted: false,
          mediaUrl: { in: variants },
          mediaSize: { not: null },
        },
      }),
      prisma.quickReply.count({
        where: {
          tenantId,
          mediaUrl: { in: variants },
          mediaSize: { not: null },
        },
      }),
      prisma.mediaAsset.count({
        where: {
          tenantId,
          url: { in: variants },
          deletedAt: null,
        },
      }),
    ]);


  return activeMessageCount + quickReplyCount + activeAssetCount > 0;
};


const everPaid = async (tenantId) => {
  const n = await prisma.payment.count({
    where: { tenantId, status: { in: EVER_PAID_STATUSES } },
  });
  return n > 0;
};


/**
 * Step 1: warn EXPIRED, unblocked tenants 7 and 2 days before their purge date.
 * One email per tenant per purge date.
 */
export const sendDeletionWarnings = async (now = new Date()) => {
  const summary = { sent: 0, duplicate: 0, skipped: 0, failed: 0 };

  for (const days of WARN_DAYS) {
    await eachPage(
      {
        model: prisma.tenantSubscription,
        idField: "tenantId",
        where: {
          subscriptionStatus: SUBSCRIPTION.EXPIRED,
          dataDeletionDate: dayWindow(now, days),
          tenant: LIVE_TENANT,
        },
        select: {
          dataDeletionDate: true,
          planPeriodEnd: true,
          tenant: { select: { tenantName: true, email: true } },
        },
      },
      async (sub) => {
        const email = sub.tenant?.email;
        if (!email) {
          summary.skipped++;
          return;
        }
        if (
          days === 7 &&
          sub.planPeriodEnd &&
          sub.dataDeletionDate.getTime() - sub.planPeriodEnd.getTime() <= SHORT_RETENTION_MS
        ) {
          summary.skipped++;
          return;
        }

        const key = `DELETION_WARN_${days}D:${dayKey(sub.dataDeletionDate)}`;
        try {
          const result = await deliverReminder(sub.tenantId, key, () =>
            sendDataDeletionWarningEmail(email, {
              tenantName: sub.tenant.tenantName || "Customer",
              daysRemaining: String(days),
              deletionDate: formatDate(sub.dataDeletionDate),
            }),
          );
          if (result === "sent") summary.sent++;
          else summary.duplicate++;
        } catch (err) {
          summary.failed++;
          console.error(`[CRON] Deletion warning failed for tenant ${sub.tenantId}:`, err.message);
        }
      },
    );
  }

  console.log(
    `[CRON] Deletion warnings: ${summary.sent} sent, ${summary.duplicate} already sent, ${summary.skipped} skipped, ${summary.failed} failed.`,
  );
  return summary;
};


/**
 * Step 2: delete EXPIRED, unblocked tenants whose purge date has passed, through the
 * same pipeline as an admin delete (SYSTEM actor). BLOCKED accounts are never touched.
 */
export const purgeExpiredTenantsPastRetention = async (now = new Date()) => {
  const summary = { purged: 0, erasePending: 0, skipped: 0, failed: 0 };

  await eachPage(
    {
      model: prisma.tenantSubscription,
      idField: "tenantId",
      where: {
        subscriptionStatus: SUBSCRIPTION.EXPIRED,
        dataDeletionDate: { not: null, lte: now },
        tenant: LIVE_TENANT,
      },
      select: {},
    },
    async ({ tenantId }) => {
      try {
        // Re-read just before deleting: an admin may have assigned a plan or blocked the
        // account since the scan.
        const [tenant, fresh] = await Promise.all([
          prisma.tenant.findUnique({
            where: { id: tenantId },
            select: { tenantName: true, email: true, accountStatus: true, deletedAt: true },
          }),
          prisma.tenantSubscription.findUnique({
            where: { tenantId },
            select: { subscriptionStatus: true, dataDeletionDate: true },
          }),
        ]);
        if (
          !tenant ||
          tenant.deletedAt ||
          tenant.accountStatus !== ACCOUNT.ACTIVE ||
          !fresh ||
          fresh.subscriptionStatus !== SUBSCRIPTION.EXPIRED ||
          !fresh.dataDeletionDate ||
          fresh.dataDeletionDate.getTime() > now.getTime()
        ) {
          summary.skipped++;
          return;
        }

        // The delete clears the email, so read what the notice needs first.
        const email = tenant.email;
        const name = tenant.tenantName || "Customer";
        const paid = await everPaid(tenantId);

        const result = await deleteTenantService(
          tenantId,
          { confirmName: tenant.tenantName || tenant.email || "" },
          SYSTEM_ACTOR,
          { ipAddress: null, userAgent: "system:data-deletion" },
        );
        summary.purged++;
        if (result?.erasePending) summary.erasePending++;

        if (email) {
          if (paid) {
            await sendSystemDeletionConfirmation(email, {
              tenantName: name,
              tenantEmail: email,
              deletionDate: formatDate(now),
            });
          } else {
            await sendTrialDeletedEmail(email, { tenantName: name, deletionDate: now });
          }
        }
      } catch (err) {
        summary.failed++;
        console.error(`[CRON] Retention purge failed for tenant ${tenantId}:`, err.message);
      }
    },
  );

  console.log(
    `[CRON] Retention purge: ${summary.purged} deleted (${summary.erasePending} with erase pending), ${summary.skipped} skipped, ${summary.failed} failed.`,
  );
  return summary;
};


/**
 * Step 3: finish workspace erases that were interrupted (soft-deleted tenants whose
 * contentErasedAt was never stamped). Every erase step is safe to run again.
 */
export const retryInterruptedErases = async (now = new Date()) => {
  const summary = { retried: 0, completed: 0, stillPending: 0, failed: 0 };
  const cutoff = new Date(now.getTime() - ERASE_RETRY_AFTER_MS);

  await eachPage(
    {
      model: prisma.tenant,
      idField: "id",
      where: {
        accountStatus: ACCOUNT.DELETED,
        deletedAt: { not: null, lte: cutoff },
        contentErasedAt: null,
      },
      select: {},
    },
    async ({ id }) => {
      summary.retried++;
      try {
        const erase = await eraseTenantWorkspaceData(id);
        const failedSteps = erase?.failedSteps ?? [];
        if (failedSteps.length > 0) {
          summary.stillPending++;
          console.warn(`[CRON] Erase retry for tenant ${id} still has failed steps: ${failedSteps.join(", ")}`);
          return;
        }
        await prisma.tenant.updateMany({
          where: { id, contentErasedAt: null },
          data: { contentErasedAt: new Date() },
        });
        summary.completed++;
      } catch (err) {
        summary.failed++;
        console.error(`[CRON] Erase retry failed for tenant ${id}:`, err.message);
      }
    },
  );

  if (summary.retried > 0) {
    console.log(
      `[CRON] Erase retry: ${summary.completed} completed, ${summary.stillPending} still pending, ${summary.failed} failed.`,
    );
  }
  return summary;
};


/**
 * Step 4: hard-deletes soft-deleted Message media and MediaAsset rows older than 14 days,
 * removing physical files from disk and reclaiming tenant storage quota.
 */
export const purgeSoftDeletedMedia = async (now = new Date()) => {
  const cutoff = new Date(
    now.getTime() - SOFT_DELETED_MEDIA_RETENTION_DAYS * DAY_MS,
  );


  let purgedMessages = 0;
  let purgedAssets = 0;


  // Part A: Soft-deleted Messages with media older than 14 days
  const expiredMessages = await prisma.message.findMany({
    where: {
      isDeleted: true,
      deletedAt: { not: null, lte: cutoff },
      OR: [{ mediaUrl: { not: null } }, { mediaSize: { not: null } }],
    },
    select: {
      id: true,
      mediaUrl: true,
      conversation: { select: { tenantId: true } },
    },
    take: 1000,
  });


  for (const msg of expiredMessages) {
    const tenantId = msg.conversation?.tenantId;
    const normalizedUrl = msg.mediaUrl ? normalizeMediaUrl(msg.mediaUrl) : null;


    // Null out mediaUrl & mediaSize first so reference checks see this message as released
    await prisma.message.update({
      where: { id: msg.id },
      data: { mediaUrl: null, mediaSize: null },
    });
    purgedMessages++;


    if (tenantId && normalizedUrl) {
      const localPath = resolveLocalMediaPath(normalizedUrl);
      if (localPath) {
        const stillUsed = await isMediaUrlStillReferenced(
          tenantId,
          normalizedUrl,
        );
        if (!stillUsed) {
          await fs.unlink(localPath).catch(() => {});
        }
      }
    }
  }


  // Part B: Soft-deleted MediaAsset rows (Flow media, Template headers) older than 14 days
  const expiredAssets = await prisma.mediaAsset.findMany({
    where: {
      deletedAt: { not: null, lte: cutoff },
    },
    take: 1000,
  });


  for (const asset of expiredAssets) {
    const normalizedUrl = normalizeMediaUrl(asset.url);


    await prisma.mediaAsset.delete({
      where: { id: asset.id },
    });
    purgedAssets++;


    const localPath = resolveLocalMediaPath(normalizedUrl);
    if (localPath) {
      const stillUsed = await isMediaUrlStillReferenced(
        asset.tenantId,
        normalizedUrl,
      );
      if (!stillUsed) {
        await fs.unlink(localPath).catch(() => {});
      }
    }
  }


  if (purgedMessages > 0 || purgedAssets > 0) {
    console.log(
      `[CRON] 14-day media purge removed ${purgedMessages} soft-deleted message media record(s) and ${purgedAssets} MediaAsset row(s).`,
    );
  }


  return { purgedMessages, purgedAssets };
};


export const runDataDeletionJob = async (now = new Date()) => {
  console.log("[CRON] Data deletion job started.");
  const result = {};
  const steps = [
    ["warnings", sendDeletionWarnings],
    ["purge", purgeExpiredTenantsPastRetention],
    ["erasureRetry", retryInterruptedErases],
    ["mediaPurge", purgeSoftDeletedMedia],
  ];
  for (const [name, fn] of steps) {
    try {
      result[name] = await fn(now);
    } catch (err) {
      result[name] = { failed: true };
      console.error(`[CRON] Data deletion step "${name}" failed:`, err);
    }
  }
  console.log("[CRON] Data deletion job done.");
  return result;
};


let running = false;

export const startDataDeletionJob = () => {
  cron.schedule(
    "0 2 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await runDataDeletionJob();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log("[CRON] Data deletion job scheduled (02:00 UTC daily).");
};


export default runDataDeletionJob;

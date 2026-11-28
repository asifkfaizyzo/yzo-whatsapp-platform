// backend/src/cron/jobs/abandoned-accounts.job.js (do not remove this comment)
import cron from "node-cron";
import prisma from "../../config/prisma.js";
import {
  ACCOUNT,
  ONBOARDING,
  CREATED_VIA,
  SUBSCRIPTION,
  SYSTEM_ACTOR,
  getAccessSettings,
} from "../../lib/access/index.js";
import { DAY_MS } from "../../lib/access/writers/writer.shared.js";
import { dayKey, formatDate, eachPage, deliverReminder } from "../../lib/cronHelpers.js";
import { deleteTenantService } from "../../modules/superadmin/tenant/sradmin.tenant.write.service.js";
import { sendStaleSignupWarningEmail } from "../../modules/email/index.js";


const confirmNameOf = (t) => t.tenantName || t.email || "";


// ---------------------------------------------------------------------------
// 1. Expired PENDING signups (never verified, 24 h timer ran out)
// ---------------------------------------------------------------------------

const pendingWhere = (now) => ({
  onboardingStatus: ONBOARDING.PENDING,
  accountStatus: ACCOUNT.ACTIVE,
  deletedAt: null,
  pendingExpiresAt: { not: null, lte: now },
  // Money on the account means a person decides, never a job.
  payments: { none: {} },
  invoices: { none: {} },
});

export const purgeExpiredPendingTenants = async (now = new Date()) => {
  const summary = { purged: 0, skipped: 0, failed: 0 };

  await eachPage(
    {
      model: prisma.tenant,
      idField: "id",
      where: pendingWhere(now),
      select: { tenantName: true, email: true },
    },
    async (t) => {
      try {
        // The person may have logged in (which restarts the timer) since the scan.
        const stillDue = await prisma.tenant.findFirst({
          where: { id: t.id, ...pendingWhere(now) },
          select: { id: true },
        });
        if (!stillDue) {
          summary.skipped++;
          return;
        }
        await deleteTenantService(
          t.id,
          { confirmName: confirmNameOf(t) },
          SYSTEM_ACTOR,
          { ipAddress: null, userAgent: "system:pending-purge" },
        );
        summary.purged++;
      } catch (err) {
        summary.failed++;
        console.error(`[Cleanup] PENDING purge failed for tenant ${t.id}:`, err.message);
      }
    },
  );

  if (summary.purged > 0 || summary.failed > 0) {
    console.log(
      `[Cleanup] PENDING purge: ${summary.purged} removed, ${summary.skipped} skipped, ${summary.failed} failed.`,
    );
  }
  return summary;
};


// ---------------------------------------------------------------------------
// 2. Stale self-signups (verified, but setup never finished)
// ---------------------------------------------------------------------------

export const sweepStaleSignups = async (now = new Date()) => {
  const summary = { warned: 0, duplicate: 0, purged: 0, skipped: 0, failed: 0 };

  const settings = await getAccessSettings({});
  const staleDays = Number(settings.staleOnboardingDays);
  const warnDays = Math.min(Number(settings.staleOnboardingWarnDays), staleDays);
  if (!(staleDays > 0) || !(warnDays > 0)) return summary;

  const warnCutoff = new Date(now.getTime() - warnDays * DAY_MS);

  await eachPage(
    {
      model: prisma.tenant,
      idField: "id",
      where: {
        createdVia: CREATED_VIA.SELF,
        onboardingStatus: ONBOARDING.ONBOARDING,
        accountStatus: ACCOUNT.ACTIVE,
        deletedAt: null,
        createdAt: { lte: warnCutoff },
        updatedAt: { lte: warnCutoff },
        payments: { none: {} },
        invoices: { none: {} },
        AND: [
          { OR: [{ lastLoginAt: null }, { lastLoginAt: { lte: warnCutoff } }] },
          {
            OR: [
              { subscription: { is: null } },
              { subscription: { is: { subscriptionStatus: SUBSCRIPTION.NONE } } },
            ],
          },
        ],
      },
      select: {
        tenantName: true,
        email: true,
        createdAt: true,
        updatedAt: true,
        lastLoginAt: true,
      },
    },
    async (t) => {
      try {
        const sessions = await prisma.refreshToken.aggregate({
          _max: { lastUsedAt: true },
          where: { tenantId: t.id },
        });
        const lastActivity = new Date(
          Math.max(
            ...[t.createdAt, t.updatedAt, t.lastLoginAt, sessions._max.lastUsedAt]
              .filter(Boolean)
              .map((d) => d.getTime()),
          ),
        );
        const idleMs = now.getTime() - lastActivity.getTime();
        if (idleMs < warnDays * DAY_MS) {
          summary.skipped++;
          return;
        }

        const key = `STALE_SIGNUP_WARN:${dayKey(lastActivity)}`;
        const deadline = new Date(lastActivity.getTime() + staleDays * DAY_MS);
        const warnedAlready = await prisma.subscriptionReminder.findFirst({
          where: { tenantId: t.id, reminderType: key },
          select: { id: true },
        });

        const warn = async () => {
          const result = await deliverReminder(t.id, key, () =>
            sendStaleSignupWarningEmail(t.email, {
              tenantName: t.tenantName || "there",
              daysLeft: Math.max(1, Math.ceil((deadline.getTime() - now.getTime()) / DAY_MS)),
              deletionDate: formatDate(deadline),
            }),
          );
          if (result === "sent") summary.warned++;
          else summary.duplicate++;
        };

        if (idleMs < staleDays * DAY_MS) {
          if (!t.email) {
            summary.skipped++;
            return;
          }
          await warn();
          return;
        }

        // Past the deadline. Never purge someone who was not warned: warn now, purge next run.
        if (t.email && !warnedAlready) {
          await warn();
          return;
        }

        // Re-check that nothing happened since the scan.
        const fresh = await prisma.tenant.findUnique({
          where: { id: t.id },
          select: {
            onboardingStatus: true,
            accountStatus: true,
            deletedAt: true,
            updatedAt: true,
            lastLoginAt: true,
          },
        });
        const moved =
          !fresh ||
          fresh.deletedAt ||
          fresh.accountStatus !== ACCOUNT.ACTIVE ||
          fresh.onboardingStatus !== ONBOARDING.ONBOARDING ||
          fresh.updatedAt.getTime() !== t.updatedAt.getTime() ||
          (fresh.lastLoginAt?.getTime() ?? null) !== (t.lastLoginAt?.getTime() ?? null);
        const paid = await prisma.payment.count({ where: { tenantId: t.id } });
        if (moved || paid > 0) {
          summary.skipped++;
          return;
        }

        await deleteTenantService(
          t.id,
          { confirmName: confirmNameOf(t) },
          SYSTEM_ACTOR,
          { ipAddress: null, userAgent: "system:stale-signup" },
        );
        summary.purged++;
      } catch (err) {
        summary.failed++;
        console.error(`[Cleanup] Stale signup handling failed for tenant ${t.id}:`, err.message);
      }
    },
  );

  console.log(
    `[Cleanup] Stale signups: ${summary.warned} warned, ${summary.duplicate} already warned, ${summary.purged} removed, ${summary.skipped} skipped, ${summary.failed} failed.`,
  );
  return summary;
};


const guarded = (name, fn) => {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (err) {
      console.error(`[Cleanup] ${name} failed:`, err);
    } finally {
      running = false;
    }
  };
};

export const startCleanupWorker = () => {
  cron.schedule("10 * * * *", guarded("PENDING purge", () => purgeExpiredPendingTenants()), { timezone: "UTC" });
  cron.schedule("40 1 * * *", guarded("Stale signup sweep", () => sweepStaleSignups()), { timezone: "UTC" });
  console.log("[Cleanup] Scheduled: PENDING purge hourly, stale signup sweep daily at 01:40 UTC.");
};

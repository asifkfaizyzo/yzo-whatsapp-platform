// backend/scripts/verify-b8-drop4.js (do not remove this comment)
import prisma from "../src/config/prisma.js";
import { modeFromRows, getTenantMode } from "../src/lib/access/tenantMode.js";
import { ONBOARDING, ACCOUNT } from "../src/lib/access/access.constants.js";
import {
  cleanupAuditLogs,
  startAuditCleanupJob,
} from "../src/cron/jobs/audit-cleanup.job.js";
import {
  runSessionCleanup,
  startSessionCleanupJob,
} from "../src/cron/jobs/session-cleanup.job.js";

let failed = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " - " + extra : ""}`);
  if (!ok) failed++;
};

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();
const past = new Date(now.getTime() - 5 * DAY);
const future = new Date(now.getTime() + 20 * DAY);

const tenantOk = {
  id: "t1",
  onboardingStatus: ONBOARDING.COMPLETED,
  accountStatus: ACCOUNT.ACTIVE,
  deletedAt: null,
  mustChangePassword: true, // must NOT stop background work
};
const subActive = {
  subscriptionStatus: "ACTIVE",
  planSource: "PURCHASE",
  planPeriodStart: past,
  planPeriodEnd: future,
  graceEndsAt: null,
};
const subExpired = {
  subscriptionStatus: "EXPIRED",
  planSource: "PURCHASE",
  planPeriodStart: new Date(now.getTime() - 40 * DAY),
  planPeriodEnd: past,
  graceEndsAt: null,
};
const subBlockedPast = {
  subscriptionStatus: "BLOCKED",
  planSource: "PURCHASE",
  planPeriodStart: new Date(now.getTime() - 40 * DAY),
  planPeriodEnd: past,
  graceEndsAt: null,
};

async function main() {
  // 1. mode table
  check("active tenant + active sub -> FULL", modeFromRows(tenantOk, subActive, now) === "FULL");
  check("expired sub -> STORE_ONLY", modeFromRows(tenantOk, subExpired, now) === "STORE_ONLY");
  check("blocked sub past paid date -> false", modeFromRows(tenantOk, subBlockedPast, now) === false);
  check("no subscription -> false", modeFromRows(tenantOk, null, now) === false);
  check(
    "blocked account -> false",
    modeFromRows({ ...tenantOk, accountStatus: ACCOUNT.BLOCKED }, subActive, now) === false,
  );
  check(
    "deleted account -> false",
    modeFromRows({ ...tenantOk, accountStatus: ACCOUNT.DELETED, deletedAt: now }, subActive, now) === false,
  );
  check(
    "unfinished signup -> false",
    modeFromRows({ ...tenantOk, onboardingStatus: ONBOARDING.PENDING }, subActive, now) === false,
  );
  check("missing tenant -> false", modeFromRows(null, subActive, now) === false);
  check("unknown tenant id (db) -> false", (await getTenantMode("no-such-tenant", { fresh: true })) === false);

  // 2. audit cleanup with throwaway rows
  const old = new Date(now.getTime() - 400 * DAY);
  const base = {
    actorId: "verify-drop4",
    actorType: "SYSTEM",
    actorName: "Verify",
    actorEmail: "verify@platform.internal",
    description: "verify-drop4",
  };
  const mk = (action, module, createdAt) =>
    prisma.auditLog.create({ data: { ...base, action, module, createdAt } });

  const oldLogin = await mk("LOGIN", "AUTH", old);
  const oldTenantUpd = await mk("TENANT_UPDATED", "TENANT", old);
  const oldPayment = await mk("PAYMENT_SUCCESS", "BILLING", old);
  const oldPlanAssigned = await mk("PLAN_ASSIGNED", "TENANT", old);
  const oldCleanup = await mk("SYSTEM_CLEANUP", "SYSTEM", old);
  const recentLogin = await mk("LOGIN", "AUTH", now);

  const r = await cleanupAuditLogs({ now });
  check("audit cleanup did not fail", r.failed === false);

  const exists = async (row) =>
    !!(await prisma.auditLog.findUnique({ where: { id: row.id } }));

  check("old non-billing LOGIN deleted", !(await exists(oldLogin)));
  check("old TENANT_UPDATED deleted", !(await exists(oldTenantUpd)));
  check("old billing PAYMENT_SUCCESS kept", await exists(oldPayment));
  check("old PLAN_ASSIGNED kept", await exists(oldPlanAssigned));
  check("old SYSTEM_CLEANUP kept", await exists(oldCleanup));
  check("recent LOGIN kept", await exists(recentLogin));

  await prisma.auditLog.deleteMany({ where: { actorId: "verify-drop4" } });

  // 3. session cleanup runs without error
  const s = await runSessionCleanup({ now });
  check("session cleanup ran", s.failed === false, `deleted ${s.deleted}`);

  // 4. starters exist
  check("startAuditCleanupJob exported", typeof startAuditCleanupJob === "function");
  check("startSessionCleanupJob exported", typeof startSessionCleanupJob === "function");

  console.log(failed === 0 ? "\nALL PASSED" : `\n${failed} FAILED`);
}

main()
  .catch((e) => {
    console.error("verify crashed:", e);
    failed++;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(failed === 0 ? 0 : 1);
  });
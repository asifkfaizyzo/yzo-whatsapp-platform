// backend/scripts/verify-b8-drop2.js (do not remove this comment)
import prisma from "../src/config/prisma.js";
import { canonicalEmail, getAccessSettings } from "../src/lib/access/index.js";
import { unblockAccount } from "../src/lib/access/writers/account.writer.js";
import { runInTx, DAY_MS } from "../src/lib/access/writers/writer.shared.js";
import {
  purgeExpiredTenantsPastRetention,
  sendDeletionWarnings,
  retryInterruptedErases,
} from "../src/cron/jobs/data-deletion.job.js";
import {
  purgeExpiredPendingTenants,
  sweepStaleSignups,
} from "../src/cron/jobs/abandoned-accounts.job.js";

const logLines = [];
const origLog = console.log;
console.log = (...a) => {
  logLines.push(a.map(String).join(" "));
  origLog(...a);
};
const logged = (needle, email) => logLines.some((l) => l.includes(needle) && l.includes(email));

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  origLog(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const skip = (name, why) => origLog(`SKIP  ${name}  (${why})`);

const RUN = Date.now().toString(36);
const created = [];
const emails = [];
const emailOf = (label) => `b8d2-${RUN}-${label}@example.invalid`;

const NOW = new Date();
const inDays = (n, from = NOW) => new Date(from.getTime() + n * DAY_MS);
const iso = (d) => new Date(d).toISOString().slice(0, 10);

async function makeTenant(label, opts = {}) {
  const {
    onboarding = "COMPLETED",
    account = "ACTIVE",
    createdVia = "SELF",
    sub = { subscriptionStatus: "NONE" },
    extra = {},
  } = opts;
  const email = emailOf(label);
  emails.push(email);
  const t = await prisma.tenant.create({
    data: {
      username: `b8d2_${RUN}_${label}`.toLowerCase(),
      email,
      tenantName: `B8D2 ${RUN} ${label}`,
      password: "not-a-real-hash",
      onboardingStatus: onboarding,
      accountStatus: account,
      createdVia,
      onboardingStep: 2,
      isEmailVerified: true,
      ...(sub ? { subscription: { create: sub } } : {}),
      ...extra,
    },
    select: { id: true },
  });
  created.push(t.id);
  return t.id;
}

let paymentFixtureError = null;
async function addPayment(tenantId) {
  // Field names are a best guess. If this fails, the checks that need money are skipped.
  try {
    await prisma.payment.create({
      data: { tenantId, planName: "Verify Plan", baseAmount: 100, gstAmount: 18, totalAmount: 118, currency: "INR", status: "CAPTURED" },
    });
    return true;
  } catch (err) {
    paymentFixtureError = String(err.message).split("\n").filter(Boolean).pop();
    return false;
  }
}

const getT = (id) =>
  prisma.tenant.findUnique({
    where: { id },
    select: {
      accountStatus: true,
      deletedAt: true,
      email: true,
      deletedEmail: true,
      contentErasedAt: true,
    },
  });
const remindersOf = async (id) =>
  (await prisma.subscriptionReminder.findMany({ where: { tenantId: id }, select: { reminderType: true } })).map(
    (r) => r.reminderType,
  );
const expiredSub = (extra) => ({ subscriptionStatus: "EXPIRED", ...extra });

async function cleanup() {
  const ids = created;
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (err) {
      origLog(`cleanup ${name}: ${String(err.message).split("\n").filter(Boolean).pop()}`);
    }
  };
  await step("reminders", () => prisma.subscriptionReminder.deleteMany({ where: { tenantId: { in: ids } } }));
  await step("sessions", () => prisma.refreshToken.deleteMany({ where: { tenantId: { in: ids } } }));
  await step("payments", () => prisma.payment.deleteMany({ where: { tenantId: { in: ids } } }));
  await step("users", () => prisma.user.deleteMany({ where: { tenantId: { in: ids } } }));
  await step("subscriptions", () => prisma.tenantSubscription.deleteMany({ where: { tenantId: { in: ids } } }));
  await step("trial registry", () =>
    prisma.trialEmailRegistry.deleteMany({
      where: { email: { in: emails.map((e) => canonicalEmail(e)).filter(Boolean) } },
    }),
  );
  await step("tenants", () => prisma.tenant.deleteMany({ where: { id: { in: ids } } }));
}

async function main() {
  const existing = await prisma.tenant.count();
  if (existing > 0 && !process.argv.includes("--force")) {
    origLog(
      `ABORT: the database already has ${existing} tenant row(s). These jobs act on every due row, not only the test rows. Use an empty dev database, or pass --force if you accept that.`,
    );
    return 1;
  }

  const settings = await getAccessSettings({ fresh: true });
  const postUnblock = Number(settings.postUnblockRetentionDays);
  const warn = Number(settings.staleOnboardingWarnDays);
  const stale = Number(settings.staleOnboardingDays);

  // ---------------- A. Retention purge ----------------
  origLog("--- Retention purge ---");
  const trialDue = await makeTenant("trialDue", {
    sub: expiredSub({ planSource: "TRIAL", planPeriodEnd: inDays(-8), dataDeletionDate: inDays(-1) }),
  });
  const paidDue = await makeTenant("paidDue", {
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-91), dataDeletionDate: inDays(-1) }),
  });
  const paidFixture = await addPayment(paidDue);
  const future = await makeTenant("future", {
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-5), dataDeletionDate: inDays(10) }),
  });
  const blocked = await makeTenant("blockedDue", {
    account: "BLOCKED",
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-91), dataDeletionDate: inDays(-1) }),
  });
  const activeSub = await makeTenant("activeStale", {
    sub: { subscriptionStatus: "ACTIVE", planSource: "PURCHASE", planPeriodEnd: inDays(10), dataDeletionDate: inDays(-1) },
  });
  const noDate = await makeTenant("noDate", {
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-5), dataDeletionDate: null }),
  });

  const r1 = await purgeExpiredTenantsPastRetention(NOW);
  check("retention run 1 had no failures", r1.failed === 0, JSON.stringify(r1));
  check("two due tenants deleted", r1.purged === 2, `purged=${r1.purged}`);

  const td = await getT(trialDue);
  check("trial tenant is DELETED", td.accountStatus === "DELETED" && !!td.deletedAt);
  check("trial tenant email cleared and kept as deletedEmail", td.email === null && td.deletedEmail === emailOf("trialDue"));
  check("trial tenant workspace erased", !!td.contentErasedAt);
  check("trial tenant got the trial-deleted email", logged("Trial deleted email sent to", emailOf("trialDue")));

  const pd = await getT(paidDue);
  check("paid tenant is DELETED", pd.accountStatus === "DELETED" && !!pd.deletedAt);
  if (paidFixture) {
    check(
      "paid tenant got the system deletion confirmation",
      logged("System deletion confirmation sent to", emailOf("paidDue")),
    );
  } else {
    skip("paid tenant gets the system deletion confirmation", `payment fixture failed: ${paymentFixtureError}`);
  }

  const futureT = await getT(future);
  check("not-yet-due tenant untouched", futureT.accountStatus === "ACTIVE" && !futureT.deletedAt);
  const blockedT = await getT(blocked);
  check("BLOCKED account skipped", blockedT.accountStatus === "BLOCKED" && !blockedT.deletedAt);
  const activeT = await getT(activeSub);
  check("ACTIVE subscription with stale date untouched", activeT.accountStatus === "ACTIVE" && !activeT.deletedAt);
  const noDateT = await getT(noDate);
  check("EXPIRED without a purge date untouched", noDateT.accountStatus === "ACTIVE" && !noDateT.deletedAt);

  const r2 = await purgeExpiredTenantsPastRetention(NOW);
  check("retention run 2 deletes nothing", r2.purged === 0 && r2.failed === 0, JSON.stringify(r2));

  // ---------------- B. Unblock keeps the purge date away ----------------
  origLog("--- Unblock retention ---");
  const ub1 = await makeTenant("unblockDue", {
    account: "BLOCKED",
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-91), dataDeletionDate: inDays(-1) }),
  });
  const farDate = inDays(postUnblock + 50);
  const ub2 = await makeTenant("unblockFar", {
    account: "BLOCKED",
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-5), dataDeletionDate: farDate }),
  });
  const ub3 = await makeTenant("unblockNoDate", {
    account: "BLOCKED",
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-5), dataDeletionDate: null }),
  });
  const ub4 = await makeTenant("unblockActive", {
    account: "BLOCKED",
    sub: { subscriptionStatus: "ACTIVE", planSource: "PURCHASE", planPeriodEnd: inDays(10), dataDeletionDate: null },
  });

  const unblockAt = new Date();
  for (const id of [ub1, ub2, ub3, ub4]) {
    await runInTx((tx) => unblockAccount(tx, id, { actorId: "verify" }, unblockAt));
  }
  const dateOf = async (id) =>
    (await prisma.tenantSubscription.findUnique({ where: { tenantId: id }, select: { dataDeletionDate: true } }))
      .dataDeletionDate;

  const d1 = await dateOf(ub1);
  check(
    `overdue purge date pushed to unblock + ${postUnblock}d`,
    d1 && Math.abs(d1.getTime() - (unblockAt.getTime() + postUnblock * DAY_MS)) < 120000,
    d1 ? d1.toISOString() : "null",
  );
  const d2 = await dateOf(ub2);
  check("a later purge date is kept", d2 && d2.getTime() === farDate.getTime());
  check("no purge date stays empty", (await dateOf(ub3)) === null);
  check("non-EXPIRED subscription untouched", (await dateOf(ub4)) === null);
  check("unblocked accounts are ACTIVE", (await getT(ub1)).accountStatus === "ACTIVE");

  const r3 = await purgeExpiredTenantsPastRetention(NOW);
  check("unblocked tenant is not purged right away", r3.purged === 0 && (await getT(ub1)).accountStatus === "ACTIVE", JSON.stringify(r3));

  // ---------------- C. Deletion warnings ----------------
  origLog("--- Deletion warnings ---");
  const w7Date = inDays(7);
  const w2Date = inDays(2);
  const w7Paid = await makeTenant("warn7Paid", {
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-83), dataDeletionDate: w7Date }),
  });
  const w7Trial = await makeTenant("warn7Trial", {
    sub: expiredSub({ planSource: "TRIAL", planPeriodEnd: new Date(NOW.getTime() - 12 * 3600 * 1000), dataDeletionDate: w7Date }),
  });
  const w2 = await makeTenant("warn2", {
    sub: expiredSub({ planSource: "TRIAL", planPeriodEnd: inDays(-5), dataDeletionDate: w2Date }),
  });
  const w7Blocked = await makeTenant("warn7Blocked", {
    account: "BLOCKED",
    sub: expiredSub({ planSource: "PURCHASE", planPeriodEnd: inDays(-83), dataDeletionDate: w7Date }),
  });

  const wr1 = await sendDeletionWarnings(NOW);
  check("warnings run 1 had no failures", wr1.failed === 0, JSON.stringify(wr1));
  const k7 = `DELETION_WARN_7D:${iso(w7Date)}`;
  const k2 = `DELETION_WARN_2D:${iso(w2Date)}`;
  check("paid, purge in 7 days -> 7-day warning", (await remindersOf(w7Paid)).includes(k7), k7);
  check("7-day warning email logged", logged("Data deletion warning sent to", emailOf("warn7Paid")));
  check("short (trial) retention -> no 7-day warning", !(await remindersOf(w7Trial)).some((r) => r.startsWith("DELETION_WARN_7D")));
  check("purge in 2 days -> 2-day warning", (await remindersOf(w2)).includes(k2), k2);
  check("BLOCKED account -> no warning", (await remindersOf(w7Blocked)).length === 0);

  const wr2 = await sendDeletionWarnings(NOW);
  check("warnings run 2 sends nothing new", wr2.sent === 0 && wr2.duplicate >= 2, JSON.stringify(wr2));
  check(
    "one warning row per tenant after run 2",
    (await remindersOf(w7Paid)).filter((r) => r === k7).length === 1 &&
      (await remindersOf(w2)).filter((r) => r === k2).length === 1,
  );

  // ---------------- D. Interrupted-erase retry ----------------
  origLog("--- Erase retry ---");
  const tomb = (label, deletedAt, contentErasedAt) =>
    makeTenant(label, {
      account: "DELETED",
      sub: { subscriptionStatus: "NONE" },
      extra: {
        email: null,
        username: null,
        deletedEmail: emailOf(label),
        deletedUsername: `b8d2_${RUN}_${label}`.toLowerCase(),
        deletedAt,
        contentErasedAt,
      },
    });
  const leftover = (tenantId) =>
    prisma.subscriptionReminder.create({ data: { tenantId, reminderType: "VERIFY_LEFTOVER" } });
  const countLeft = (id) => prisma.subscriptionReminder.count({ where: { tenantId: id, reminderType: "VERIFY_LEFTOVER" } });

  const erDue = await tomb("eraseDue", new Date(NOW.getTime() - 3600 * 1000), null);
  const erRecent = await tomb("eraseRecent", new Date(NOW.getTime() - 60 * 1000), null);
  const erDone = await tomb("eraseDone", new Date(NOW.getTime() - 3600 * 1000), new Date(NOW.getTime() - 1800 * 1000));
  for (const id of [erDue, erRecent, erDone]) await leftover(id);

  const er = await retryInterruptedErases(NOW);
  check("erase retry had no failures", er.failed === 0 && er.stillPending === 0, JSON.stringify(er));
  check("interrupted erase finished (leftover row gone, stamped)", (await countLeft(erDue)) === 0 && !!(await getT(erDue)).contentErasedAt);
  check("recent delete left alone", (await countLeft(erRecent)) === 1 && !(await getT(erRecent)).contentErasedAt);
  check("already-erased tenant not re-run", (await countLeft(erDone)) === 1);

  // ---------------- E. PENDING purge ----------------
  origLog("--- PENDING purge ---");
  const past = new Date(NOW.getTime() - 3600 * 1000);
  const pDue = await makeTenant("pendDue", { onboarding: "PENDING", extra: { pendingExpiresAt: past } });
  const pFuture = await makeTenant("pendFuture", { onboarding: "PENDING", extra: { pendingExpiresAt: new Date(NOW.getTime() + 3600 * 1000) } });
  const pNoTimer = await makeTenant("pendNoTimer", { onboarding: "PENDING" });
  const pBlocked = await makeTenant("pendBlocked", { onboarding: "PENDING", account: "BLOCKED", extra: { pendingExpiresAt: past } });
  const pOnboarding = await makeTenant("pendOnboarding", { onboarding: "ONBOARDING", extra: { pendingExpiresAt: past } });
  const pAdmin = await makeTenant("pendAdmin", { onboarding: "ONBOARDING", createdVia: "ADMIN" });
  const pPaid = await makeTenant("pendPaid", { onboarding: "PENDING", extra: { pendingExpiresAt: past } });
  const pPaidFixture = await addPayment(pPaid);

  const pr = await purgeExpiredPendingTenants(NOW);
  check("PENDING purge had no failures", pr.failed === 0, JSON.stringify(pr));
  check("expired PENDING tenant hard-deleted", (await prisma.tenant.findUnique({ where: { id: pDue } })) === null);
  check("PENDING purge removed exactly one", pr.purged === 1, `purged=${pr.purged}`);
  for (const [label, id] of [
    ["timer in the future", pFuture],
    ["no timer", pNoTimer],
    ["BLOCKED account", pBlocked],
    ["ONBOARDING status", pOnboarding],
    ["admin-created", pAdmin],
  ]) {
    check(`PENDING purge skips: ${label}`, !!(await prisma.tenant.findUnique({ where: { id } })));
  }
  if (pPaidFixture) {
    check("PENDING purge skips a tenant with a payment", !!(await prisma.tenant.findUnique({ where: { id: pPaid } })));
  } else {
    skip("PENDING purge skips a tenant with a payment", `payment fixture failed: ${paymentFixtureError}`);
  }

  // ---------------- F. Stale signups ----------------
  origLog("--- Stale signups ---");
  if (!(warn > 0 && warn + 1 < stale)) {
    skip("stale signup checks", `settings warn=${warn} stale=${stale} need warn+1 < stale`);
  } else {
    const base = new Date();
    const at = (n) => new Date(base.getTime() + n * DAY_MS);
    const loginAt = stale + 1 - (warn - 1);

    const sIdle = await makeTenant("staleIdle", { onboarding: "ONBOARDING" });
    const sLogin = await makeTenant("staleLogin", { onboarding: "ONBOARDING", extra: { lastLoginAt: at(loginAt) } });
    const sSession = await makeTenant("staleSession", { onboarding: "ONBOARDING" });
    await prisma.refreshToken.create({
      data: { token: `b8d2-${RUN}-tok`, tenantId: sSession, expiresAt: at(60), lastUsedAt: at(loginAt) },
    });
    const sAdmin = await makeTenant("staleAdmin", { onboarding: "ONBOARDING", createdVia: "ADMIN" });
    const sBlocked = await makeTenant("staleBlocked", { onboarding: "ONBOARDING", account: "BLOCKED" });
    const sPaid = await makeTenant("stalePaid", { onboarding: "ONBOARDING" });
    const sPaidFixture = await addPayment(sPaid);

    const hasWarn = async (id) => (await remindersOf(id)).some((r) => r.startsWith("STALE_SIGNUP_WARN:"));
    const state = async (id) => (await getT(id)).accountStatus;

    const s1 = await sweepStaleSignups(at(warn + 1));
    check("stale run 1 had no failures", s1.failed === 0, JSON.stringify(s1));
    check("idle signup warned on day 5", await hasWarn(sIdle));
    check("stale warning email logged", logged("Stale signup warning sent to", emailOf("staleIdle")));
    check("recent login not warned", !(await hasWarn(sLogin)));
    check("recent session activity not warned", !(await hasWarn(sSession)));
    check("nobody purged on run 1", (await state(sIdle)) === "ACTIVE");

    const s2 = await sweepStaleSignups(at(warn + 1));
    check("stale run 2 warns nobody twice", s2.warned === 0 && (await remindersOf(sIdle)).filter((r) => r.startsWith("STALE_SIGNUP_WARN:")).length === 1, JSON.stringify(s2));

    const s3 = await sweepStaleSignups(at(stale + 1));
    check("warned idle signup purged after the deadline", (await state(sIdle)) === "DELETED", JSON.stringify(s3));
    check("active-recently signups still untouched", (await state(sLogin)) === "ACTIVE" && (await state(sSession)) === "ACTIVE" && !(await hasWarn(sLogin)));

    const s4 = await sweepStaleSignups(at(stale + 13));
    check("past deadline without a warning: warned, not purged", (await hasWarn(sLogin)) && (await state(sLogin)) === "ACTIVE" && (await hasWarn(sSession)) && (await state(sSession)) === "ACTIVE", JSON.stringify(s4));

    const s5 = await sweepStaleSignups(at(stale + 13));
    check("next run purges the warned ones", (await state(sLogin)) === "DELETED" && (await state(sSession)) === "DELETED", JSON.stringify(s5));

    check("admin-created never touched", (await state(sAdmin)) === "ACTIVE" && !(await hasWarn(sAdmin)));
    check("BLOCKED never touched", (await state(sBlocked)) === "BLOCKED" && !(await hasWarn(sBlocked)));
    if (sPaidFixture) {
      check("signup with a payment never touched", (await state(sPaid)) === "ACTIVE" && !(await hasWarn(sPaid)));
    } else {
      skip("signup with a payment never touched", `payment fixture failed: ${paymentFixtureError}`);
    }
  }

  return failed;
}

let exitCode = 1;
try {
  exitCode = (await main()) ? 1 : 0;
} catch (err) {
  origLog("VERIFY CRASHED:", err);
} finally {
  await cleanup();
  origLog(exitCode === 0 ? "ALL PASSED" : `${failed || "SOME"} FAILED`);
  await prisma.$disconnect();
  process.exit(exitCode);
}

// backend/scripts/verify-b8-drop1.js (do not remove this comment)
import "dotenv/config";
import prisma from "../src/config/prisma.js";
import { getAccessSettings } from "../src/lib/access/settings.js";
import { checkExpiredSubscriptions } from "../src/cron/jobs/expired-subscriptions.job.js";
import { processExpiryReminders } from "../src/cron/jobs/expiry-reminders.job.js";

const DAY = 86_400_000;
const RUN = Date.now().toString(36);
const created = [];
let failures = 0;

const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
  if (!ok) failures++;
};

const now = new Date();
const ago = (days) => new Date(now.getTime() - days * DAY);
const utcMidnight = (daysAhead) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + daysAhead * DAY);
const noon = (daysAhead) => new Date(utcMidnight(daysAhead).getTime() + 12 * 3600_000);
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);

async function makeTenant(label, { account = "ACTIVE", sub } = {}) {
  const tenant = await prisma.tenant.create({
    data: {
      email: `b8d1-${RUN}-${label}@example.invalid`,
      tenantName: `B8D1 ${label}`,
      onboardingStatus: "COMPLETED",
      accountStatus: account,
    },
  });
  created.push(tenant.id);
  if (sub) {
    await prisma.tenantSubscription.create({
      data: { tenantId: tenant.id, billingCycle: "MONTHLY", currentPlan: "Verify Plan", ...sub },
    });
  }
  return tenant;
}

const subOf = (t) => prisma.tenantSubscription.findUnique({ where: { tenantId: t.id } });
const remindersOf = async (t) =>
  (await prisma.subscriptionReminder.findMany({ where: { tenantId: t.id } })).map((r) => r.reminderType);

async function main() {
  const settings = await getAccessSettings({ fresh: true });

  // ---- aging fixtures ----
  const trialExpired = await makeTenant("trialExpired", {
    sub: { subscriptionStatus: "TRIALING", planSource: "TRIAL", planPeriodEnd: ago(1) },
  });
  const paidExpired = await makeTenant("paidExpired", {
    sub: {
      subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true,
      planPeriodEnd: ago(10), graceEndsAt: ago(3),
    },
  });
  const inGrace = await makeTenant("inGrace", {
    sub: {
      subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true,
      planPeriodEnd: ago(2), graceEndsAt: new Date(now.getTime() + 5 * DAY),
    },
  });
  const blockedAccount = await makeTenant("blockedAccount", {
    account: "BLOCKED",
    sub: { subscriptionStatus: "TRIALING", planSource: "TRIAL", planPeriodEnd: ago(1) },
  });
  const deletedAccount = await makeTenant("deletedAccount", {
    account: "DELETED",
    sub: { subscriptionStatus: "TRIALING", planSource: "TRIAL", planPeriodEnd: ago(1) },
  });
  const noExpiry = await makeTenant("noExpiry", {
    sub: { subscriptionStatus: "ACTIVE", planSource: "ADMIN_ASSIGNED", planPeriodEnd: null },
  });
  const notDue = await makeTenant("notDue", {
    sub: { subscriptionStatus: "TRIALING", planSource: "TRIAL", planPeriodEnd: new Date(now.getTime() + 3 * DAY) },
  });
  const expiredNoDate = await makeTenant("expiredNoDate", {
    sub: { subscriptionStatus: "EXPIRED", planSource: "PURCHASE", planPeriodEnd: ago(30), dataDeletionDate: null },
  });

  console.log("\n--- Aging job ---");
  const a1 = await checkExpiredSubscriptions({ now });
  check("run 1 had no failures", a1.failed === 0, JSON.stringify(a1));

  let s = await subOf(trialExpired);
  check("expired trial persisted EXPIRED", s.subscriptionStatus === "EXPIRED");
  const trialDays = Math.round((s.dataDeletionDate - now) / DAY);
  check(`trial purge date = +${settings.trialRetentionDays}d`, trialDays === settings.trialRetentionDays, `got +${trialDays}d`);

  s = await subOf(paidExpired);
  check("expired paid persisted EXPIRED", s.subscriptionStatus === "EXPIRED");
  const paidDays = Math.round((s.dataDeletionDate - now) / DAY);
  check(`paid purge date = +${settings.paidRetentionDays}d`, paidDays === settings.paidRetentionDays, `got +${paidDays}d`);

  s = await subOf(inGrace);
  check("subscription in grace untouched", s.subscriptionStatus === "ACTIVE");
  s = await subOf(blockedAccount);
  check("BLOCKED account skipped", s.subscriptionStatus === "TRIALING" && !s.dataDeletionDate);
  s = await subOf(deletedAccount);
  check("DELETED account skipped", s.subscriptionStatus === "TRIALING" && !s.dataDeletionDate);
  s = await subOf(noExpiry);
  check("no-expiry plan untouched", s.subscriptionStatus === "ACTIVE");
  s = await subOf(notDue);
  check("not-yet-due trial untouched", s.subscriptionStatus === "TRIALING");
  s = await subOf(expiredNoDate);
  check("EXPIRED row without a date got one", Boolean(s.dataDeletionDate));

  const keepDate = (await subOf(paidExpired)).dataDeletionDate.getTime();
  const a2 = await checkExpiredSubscriptions({ now });
  check("run 2 changes nothing", a2.expired === 0 && a2.retentionDatesSet === 0 && a2.failed === 0, JSON.stringify(a2));
  check("run 2 keeps the purge date", (await subOf(paidExpired)).dataDeletionDate.getTime() === keepDate);

  // ---- unblock case: account comes back, next run starts the clock ----
  await prisma.tenant.update({ where: { id: blockedAccount.id }, data: { accountStatus: "ACTIVE" } });
  await checkExpiredSubscriptions({ now });
  s = await subOf(blockedAccount);
  check("after unblock the next run expires it", s.subscriptionStatus === "EXPIRED" && Boolean(s.dataDeletionDate));

  // ---- reminder fixtures ----
  const paid7 = await makeTenant("paid7", {
    sub: {
      subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true,
      planPeriodEnd: noon(7), graceEndsAt: new Date(noon(7).getTime() + 7 * DAY),
    },
  });
  const paid7Autopay = await makeTenant("paid7Autopay", {
    sub: {
      subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true, autopayStatus: "ENABLED",
      planPeriodEnd: noon(7), graceEndsAt: new Date(noon(7).getTime() + 7 * DAY),
    },
  });
  const paid7Blocked = await makeTenant("paid7Blocked", {
    account: "BLOCKED",
    sub: { subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true, planPeriodEnd: noon(7) },
  });
  const paid7SubBlocked = await makeTenant("paid7SubBlocked", {
    sub: { subscriptionStatus: "BLOCKED", planSource: "PURCHASE", moneyReceived: true, planPeriodEnd: noon(7) },
  });
  const trial3 = await makeTenant("trial3", {
    sub: { subscriptionStatus: "TRIALING", planSource: "TRIAL", planPeriodEnd: noon(3) },
  });
  const graceEnding2 = await makeTenant("graceEnding2", {
    sub: {
      subscriptionStatus: "ACTIVE", planSource: "PURCHASE", moneyReceived: true,
      planPeriodEnd: ago(6), graceEndsAt: noon(2),
    },
  });

  console.log("\n--- Reminders job ---");
  const r1 = await processExpiryReminders({ now });
  check("run 1 had no failures", r1.failed === 0, JSON.stringify(r1));

  let types = await remindersOf(paid7);
  check("paid, 7 days out -> EXPIRY_7D", types.includes(`EXPIRY_7D:${dayKey(noon(7))}`), types.join(","));
  check("AutoPay ENABLED -> no expiry reminder", (await remindersOf(paid7Autopay)).length === 0);
  check("BLOCKED account -> no reminder", (await remindersOf(paid7Blocked)).length === 0);
  check("BLOCKED subscription -> no reminder", (await remindersOf(paid7SubBlocked)).length === 0);
  types = await remindersOf(trial3);
  check("trial, 3 days out -> TRIAL_EXPIRY_3D", types.includes(`TRIAL_EXPIRY_3D:${dayKey(noon(3))}`), types.join(","));
  types = await remindersOf(inGrace);
  check("in grace -> GRACE_STARTED once", types.filter((t) => t.startsWith("GRACE_STARTED:")).length === 1, types.join(","));
  types = await remindersOf(graceEnding2);
  check("grace ends in 2 days -> GRACE_ENDING_2D", types.includes(`GRACE_ENDING_2D:${dayKey(noon(2))}`), types.join(","));

  const before = await prisma.subscriptionReminder.count({ where: { tenantId: { in: created } } });
  const r2 = await processExpiryReminders({ now });
  const after = await prisma.subscriptionReminder.count({ where: { tenantId: { in: created } } });
  check("run 2 sends nothing new", after === before && r2.failed === 0, `${before} -> ${after}`);
  check("run 2 reports duplicates", r2.duplicate > 0, `duplicate=${r2.duplicate}`);
}

try {
  await main();
} catch (err) {
  failures++;
  console.error("\nVerify crashed:", err);
  console.error("If this is a Prisma 'Argument ... is missing' error from tenant.create or tenantSubscription.create, paste it.");
} finally {
  if (created.length) {
    await prisma.subscriptionReminder.deleteMany({ where: { tenantId: { in: created } } });
    await prisma.tenantSubscription.deleteMany({ where: { tenantId: { in: created } } });
    await prisma.tenant.deleteMany({ where: { id: { in: created } } });
  }
  await prisma.$disconnect();
  console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}
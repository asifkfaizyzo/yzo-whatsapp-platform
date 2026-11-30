// backend/prisma/seed.tenant.js (do not remove this comment)
// Seeds two plans, a set of tenants covering every status combination, and their agents.
// Safe to re-run. Run from backend/:  node prisma/seed.tenant.js
import { Prisma, PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/hash.js";

const prisma = new PrismaClient();

// ══════════════════════════════════════════════════════════════════
// 1. HOW MANY TENANTS OF EACH KIND  (set a number to 0 to skip that kind)
// ══════════════════════════════════════════════════════════════════
const COUNTS = {
  pendingSignup: 1,        // self signup stuck before username/password (PENDING)
  onboardingNoPlan: 2,     // credentials set, no plan yet (ONBOARDING, sub NONE)
  adminCreatedFirstLogin: 1, // admin-created, must change password (ONBOARDING)
  trialing: 2,             // TRIALING, 10 days left
  trialEndingSoon: 1,      // TRIALING, 2 days left
  active: 3,               // ACTIVE, 20 days left
  activeExpiringSoon: 1,   // ACTIVE, 5 days left
  activeAutopayEnabled: 2, // ACTIVE + AutoPay ENABLED
  activeAutopayPaused: 1,  // ACTIVE + AutoPay PAUSED
  activeAutopayCancelled: 1, // ACTIVE + AutoPay CANCELLED (cancel requested)
  grace: 2,                // inside grace (period ended, grace not over)
  graceAutopayFailed: 1,   // inside grace + AutoPay FAILED
  expiredTrial: 1,         // EXPIRED after a trial
  expiredPaid: 1,          // EXPIRED after a paid/assigned plan
  subscriptionBlockedInPeriod: 1,   // sub BLOCKED, paid period still running
  subscriptionBlockedPastPeriod: 1, // sub BLOCKED, paid period over
  accountBlocked: 1,       // account BLOCKED
  deleted: 1,              // account DELETED (tombstoned)
};

// ══════════════════════════════════════════════════════════════════
// 2. GENERAL SETTINGS  (env override where shown)
// ══════════════════════════════════════════════════════════════════
const CONFIG = {
  // Seed emails are  <username>@<emailDomain>. ".invalid" never delivers, so the
  // reminder and status emails the app sends to these tenants go nowhere.
  emailDomain: process.env.SEED_EMAIL_DOMAIN || "seed.invalid",
  tenantPassword: process.env.SEED_TENANT_PASSWORD || "Tenant@1234",
  agentPassword: process.env.SEED_AGENT_PASSWORD || "Agent@1234",
  // Agents created under every COMPLETED, non-deleted tenant
  agents: { active: 2, deactivated: 1 },
  // true = delete all tenants on emailDomain first, then recreate (use after changing COUNTS)
  resetSeededFirst: process.env.SEED_RESET === "true",
};

const TIMING = {
  graceDays: 7,              // grace after period end (matches defaultGraceDays)
  graceOverdueDays: 3,       // how far past period end the "grace" tenants are
  trialDays: 14,
  // Kept far away so the nightly purge jobs do not delete your seed data:
  expiredRetentionDays: 60,  // EXPIRED tenants' dataDeletionDate
  pendingExpiresInDays: 365, // PENDING tenants' pendingExpiresAt
};

// Two plans are created (or reused by name). Prices are integer PAISE.
// Entitlements are left empty, so the registry defaults apply.
const PLANS = [
  { name: "Seed Starter", monthly: 49900, quarterly: 134700, annual: 479000, sortOrder: 1 },
  { name: "Seed Pro", monthly: 149900, quarterly: 404700, annual: 1439000, sortOrder: 2 },
];

const BUSINESS_NAMES = [
  "Acme Traders", "Bluebird Bakery", "Coastal Logistics", "Delta Fitness",
  "Evergreen Realty", "Fresh Basket", "Globe Travels", "Harbor Electronics",
  "Indigo Apparel", "Jade Dental", "Kite Education", "Lotus Salon",
];

// ══════════════════════════════════════════════════════════════════
// 3. SCENARIO DEFINITIONS  (what each kind of tenant looks like)
//    sub.endDays = period end relative to today (negative = in the past)
// ══════════════════════════════════════════════════════════════════
const NO_SUB = { status: "NONE" };
const paid = (endDays, extra = {}) => ({
  status: "ACTIVE", source: "ADMIN_ASSIGNED", endDays, spanDays: 30, withGrace: true, ...extra,
});
const trial = (endDays, extra = {}) => ({
  status: "TRIALING", source: "TRIAL", endDays, spanDays: TIMING.trialDays, withGrace: false, ...extra,
});

const SCENARIOS = [
  { key: "pendingSignup", slug: "pending", onboarding: "PENDING", createdVia: "SELF", step: 1,
    credentials: false, verified: false, loggedIn: false, sub: null },
  { key: "onboardingNoPlan", slug: "noplan", onboarding: "ONBOARDING", createdVia: "ADMIN", step: 3,
    credentials: true, verified: true, loggedIn: true, sub: NO_SUB },
  { key: "adminCreatedFirstLogin", slug: "firstlogin", onboarding: "ONBOARDING", createdVia: "ADMIN", step: 2,
    credentials: true, verified: false, mustChange: true, loggedIn: false, sub: NO_SUB },

  { key: "trialing", slug: "trial", sub: trial(10) },
  { key: "trialEndingSoon", slug: "trialend", sub: trial(2) },

  { key: "active", slug: "active", sub: paid(20) },
  { key: "activeExpiringSoon", slug: "expsoon", sub: paid(5) },
  { key: "activeAutopayEnabled", slug: "apon", sub: paid(20, { autopay: "ENABLED" }) },
  { key: "activeAutopayPaused", slug: "appaused", sub: paid(20, { autopay: "PAUSED" }) },
  { key: "activeAutopayCancelled", slug: "apcancel", sub: paid(8, { autopay: "CANCELLED", cancelRequestedDaysAgo: 2 }) },

  { key: "grace", slug: "grace", sub: paid(-TIMING.graceOverdueDays) },
  { key: "graceAutopayFailed", slug: "gracefail", sub: paid(-TIMING.graceOverdueDays, { autopay: "FAILED" }) },

  { key: "expiredTrial", slug: "exptrial",
    sub: { status: "EXPIRED", source: "TRIAL", endDays: -2, spanDays: TIMING.trialDays, withGrace: false } },
  { key: "expiredPaid", slug: "exppaid",
    sub: { status: "EXPIRED", source: "ADMIN_ASSIGNED", endDays: -10, spanDays: 30, withGrace: true } },

  { key: "subscriptionBlockedInPeriod", slug: "subblock",
    sub: { status: "BLOCKED", source: "ADMIN_ASSIGNED", endDays: 15, spanDays: 30, withGrace: false } },
  { key: "subscriptionBlockedPastPeriod", slug: "subblockpast",
    sub: { status: "BLOCKED", source: "ADMIN_ASSIGNED", endDays: -4, spanDays: 30, withGrace: false } },

  { key: "accountBlocked", slug: "accblock", account: "BLOCKED", sub: paid(20) },
  { key: "deleted", slug: "deleted", account: "DELETED",
    sub: { status: "EXPIRED", source: "ADMIN_ASSIGNED", endDays: -30, spanDays: 30, withGrace: true, noRetention: true } },
];

// Defaults for every scenario that does not say otherwise: a finished, logged-in tenant
const DEFAULTS = {
  onboarding: "COMPLETED", createdVia: "SELF", step: 5,
  credentials: true, verified: true, loggedIn: true, account: "ACTIVE", mustChange: false,
};

// ══════════════════════════════════════════════════════════════════
// Below this line: seeding logic
// ══════════════════════════════════════════════════════════════════
const DAY = 86_400_000;
const NOW = new Date();
const inDays = (n) => new Date(NOW.getTime() + n * DAY);

// Every field this script writes. Checked against the generated Prisma client first.
const REQUIRED_FIELDS = {
  Tenant: [
    "email", "username", "password", "tenantName", "firstName", "lastName", "phone",
    "websiteUrl", "industry", "companySize", "country", "useCase", "isEmailVerified",
    "onboardingStatus", "accountStatus", "onboardingStep", "onboardingCompletedAt",
    "pendingExpiresAt", "createdVia", "createdAt", "lastLoginAt", "blockedAt", "blockedBy",
    "blockedReason", "deletedAt", "deletedBy", "deletedEmail", "deletedUsername",
    "contentErasedAt", "mustChangePassword", "tempPasswordExpiresAt", "subscription",
  ],
  User: ["tenantId", "name", "email", "username", "password", "isActive", "mustChangePassword"],
  TenantSubscription: [
    "planId", "currentPlan", "billingCycle", "subscriptionStatus", "planSource", "moneyReceived",
    "planActivatedAt", "planPeriodStart", "planPeriodEnd", "graceEndsAt", "autopayStatus",
    "cancelRequestedAt", "dataDeletionDate", "subscriptionBlockedAt", "subscriptionBlockedBy",
    "subscriptionBlockReason",
  ],
  SubscriptionPlan: [
    "name", "description", "sortOrder", "monthlyPrice", "quarterlyPrice", "annualPrice",
    "hasTrial", "trialDays", "entitlements",
  ],
};

function preflight() {
  const models = Prisma.dmmf?.datamodel?.models;
  if (!models) return;
  const missing = [];
  for (const [model, fields] of Object.entries(REQUIRED_FIELDS)) {
    const m = models.find((x) => x.name === model);
    if (!m) { missing.push(`${model} (model not found)`); continue; }
    const have = new Set(m.fields.map((f) => f.name));
    for (const f of fields) if (!have.has(f)) missing.push(`${model}.${f}`);
  }
  if (missing.length) {
    throw new Error(
      `The Prisma client does not have these fields, nothing was written:\n  ${missing.join("\n  ")}\n` +
      `Run "npx prisma generate" first. If they are still missing, the seed needs updating.`,
    );
  }
}

async function resetSeeded() {
  const suffix = `@${CONFIG.emailDomain}`;
  const tenants = await prisma.tenant.findMany({
    where: { OR: [{ email: { endsWith: suffix } }, { deletedEmail: { endsWith: suffix } }] },
    select: { id: true },
  });
  let removed = 0;
  for (const { id } of tenants) {
    try {
      await prisma.$transaction([
        prisma.refreshToken.deleteMany({ where: { OR: [{ tenantId: id }, { user: { tenantId: id } }] } }),
        prisma.user.deleteMany({ where: { tenantId: id } }),
        prisma.tenantSubscription.deleteMany({ where: { tenantId: id } }),
        prisma.tenant.delete({ where: { id } }),
      ]);
      removed++;
    } catch (e) {
      console.warn(`  Could not remove seeded tenant ${id}: ${e.message.split("\n").pop()}`);
    }
  }
  console.log(`Reset: removed ${removed} of ${tenants.length} seeded tenants.\n`);
}

async function ensurePlans() {
  const plans = [];
  for (const p of PLANS) {
    const plan = await prisma.subscriptionPlan.upsert({
      where: { name: p.name },
      update: {},
      create: {
        name: p.name,
        description: "Seed plan for local testing",
        sortOrder: p.sortOrder,
        monthlyPrice: p.monthly,
        quarterlyPrice: p.quarterly,
        annualPrice: p.annual,
        hasTrial: true,
        trialDays: TIMING.trialDays,
        entitlements: {},
      },
      select: { id: true, name: true },
    });
    plans.push(plan);
  }
  return plans;
}

function subscriptionData(s, plan, adminId) {
  if (!s || s.status === "NONE") return { subscriptionStatus: "NONE" };

  const start = inDays(s.endDays - s.spanDays);
  const data = {
    planId: plan.id,
    currentPlan: plan.name,
    billingCycle: "MONTHLY",
    subscriptionStatus: s.status,
    planSource: s.source,
    moneyReceived: false, // no Payment rows are created by this seed
    planActivatedAt: start,
    planPeriodStart: start,
    planPeriodEnd: inDays(s.endDays),
    graceEndsAt: s.withGrace ? inDays(s.endDays + TIMING.graceDays) : null,
    autopayStatus: s.autopay || "NOT_APPLICABLE",
  };
  if (s.cancelRequestedDaysAgo != null) data.cancelRequestedAt = inDays(-s.cancelRequestedDaysAgo);
  if (s.status === "BLOCKED") {
    data.subscriptionBlockedAt = inDays(-1);
    data.subscriptionBlockedBy = adminId;
    data.subscriptionBlockReason = "Seeded block: payment dispute";
  }
  if (s.status === "EXPIRED" && !s.noRetention) data.dataDeletionDate = inDays(TIMING.expiredRetentionDays);
  return data;
}

function tenantData(spec, handle, email, ordinal, plan, adminId, passwordHash) {
  const isDeleted = spec.account === "DELETED";
  const hasProfile = spec.onboarding !== "PENDING";
  const base = BUSINESS_NAMES[ordinal % BUSINESS_NAMES.length];
  const round = Math.floor(ordinal / BUSINESS_NAMES.length);
  const businessName = round === 0 ? base : `${base} ${round + 1}`;
  const createdDaysAgo = spec.onboarding === "COMPLETED" ? 30 : 1;

  const data = {
    email: isDeleted ? null : email,
    username: isDeleted || !spec.credentials ? null : handle,
    password: spec.credentials ? passwordHash : null,
    isEmailVerified: spec.verified,
    onboardingStatus: spec.onboarding,
    accountStatus: spec.account,
    onboardingStep: spec.step,
    createdVia: spec.createdVia,
    createdAt: inDays(-createdDaysAgo),
    lastLoginAt: spec.loggedIn ? inDays(-1) : null,
    mustChangePassword: Boolean(spec.mustChange),
  };

  if (hasProfile) {
    data.tenantName = businessName;
    if (!isDeleted) {
      data.firstName = "Seed";
      data.lastName = `Owner ${ordinal + 1}`;
      data.phone = `+${919000000000 + ordinal}`;
      data.websiteUrl = `https://${handle.replace(/_/g, "-")}.example.invalid`;
      data.industry = "Retail";
      data.companySize = "11-50";
      data.country = "India";
      data.useCase = "Customer support on WhatsApp";
    }
  }
  if (spec.onboarding === "COMPLETED") data.onboardingCompletedAt = inDays(-createdDaysAgo + 1);
  if (spec.onboarding === "PENDING") data.pendingExpiresAt = inDays(TIMING.pendingExpiresInDays);
  if (spec.mustChange) data.tempPasswordExpiresAt = inDays(7);

  if (spec.account === "BLOCKED") {
    data.blockedAt = inDays(-2);
    data.blockedBy = adminId;
    data.blockedReason = "Seeded block: policy violation";
  }
  if (isDeleted) {
    data.deletedAt = inDays(-3);
    data.deletedBy = adminId;
    data.deletedEmail = email;
    data.deletedUsername = handle;
    data.contentErasedAt = inDays(-3); // tells the erase-retry job there is nothing left to do
  }

  if (spec.sub) {
    data.subscription = { create: subscriptionData(spec.sub, plan, adminId) };
  }
  return data;
}

async function seedAgents(tenantId, handle, agentHash) {
  const { active, deactivated } = CONFIG.agents;
  let created = 0;
  for (let a = 1; a <= active + deactivated; a++) {
    const username = `${handle}_agent${a}`;
    const email = `${username}@${CONFIG.emailDomain}`;
    const exists = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (exists) continue;
    await prisma.user.create({
      data: {
        tenantId,
        name: `Agent ${a}`,
        email,
        username,
        password: agentHash,
        isActive: a <= active,
        mustChangePassword: false,
      },
    });
    created++;
  }
  return created;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to run the seed with NODE_ENV=production.");
  }
  preflight();

  if (CONFIG.resetSeededFirst) await resetSeeded();

  const plans = await ensurePlans();
  console.log(`Plans ready: ${plans.map((p) => p.name).join(", ")}\n`);

  const admin = await prisma.superAdmin.findFirst({ select: { id: true } });
  const adminId = admin?.id ?? "seed-script";

  const tenantHash = await hashPassword(CONFIG.tenantPassword);
  const agentHash = await hashPassword(CONFIG.agentPassword);

  const rows = [];
  let ordinal = 0;
  let agentsCreated = 0;

  for (const raw of SCENARIOS) {
    const spec = { ...DEFAULTS, ...raw };
    if (raw.sub === undefined) spec.sub = null;
    const count = Math.max(0, Math.floor(Number(COUNTS[spec.key]) || 0));

    for (let n = 1; n <= count; n++) {
      const handle = `seed_${spec.slug}_${n}`;
      const email = `${handle}@${CONFIG.emailDomain}`;
      const plan = plans[ordinal % plans.length];

      const existing = await prisma.tenant.findFirst({
        where: { OR: [{ email }, { deletedEmail: email }] },
        select: { id: true },
      });

      let tenantId;
      let result;
      if (existing) {
        tenantId = existing.id;
        result = "already existed";
      } else {
        const t = await prisma.tenant.create({
          data: tenantData(spec, handle, email, ordinal, plan, adminId, tenantHash),
          select: { id: true },
        });
        tenantId = t.id;
        result = "created";
      }

      const wantsAgents =
        spec.onboarding === "COMPLETED" && spec.account !== "DELETED" &&
        CONFIG.agents.active + CONFIG.agents.deactivated > 0;
      if (wantsAgents) agentsCreated += await seedAgents(tenantId, handle, agentHash);

      rows.push({
        kind: spec.key,
        login: spec.account === "DELETED" || !spec.credentials ? "(none)" : email,
        onboarding: spec.onboarding,
        account: spec.account,
        subscription: spec.sub ? spec.sub.status : "(no row)",
        autopay: spec.sub?.autopay ?? "-",
        result,
      });
      ordinal++;
    }
  }

  console.table(rows);
  console.log(`Tenants: ${rows.length}. New agents created: ${agentsCreated}.`);
  console.log(`\nTenant owner password : ${CONFIG.tenantPassword}`);
  console.log(`Agent password        : ${CONFIG.agentPassword}  (agent login: <tenant handle>_agentN@${CONFIG.emailDomain})`);
}

main()
  .catch((e) => {
    console.error("Tenant seed failed:", e.message || e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import logger from "../../../config/logger.js";
import { logAdminAction } from "../../../lib/utils/admin.audit.js";
import {
  AuthError,
  ACCESS_CODES,
  ACCOUNT,
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
  ADDON_STATUS,
  PLAN_SOURCE,
  effectiveSubscription,
  getAccessSettings,
  runInTx,
  lockTenant,
  lockSubscription,
  activatePlanAccess,
  cancelPlanMandateForAssignment,
  cascadeSubscriptionBlock,
  unblockSubscription,
  extendPeriod,
  setGraceDays,
  setAddOnStatus,
} from "../../../lib/access/index.js";
import {
  createSubscriptionIntent,
  fulfillPayment,
  topUpProblem,
} from "../../../lib/fulfillment/fulfillment.service.js";
import {
  extractAddOnUnits,
  addCycleDuration,
} from "../../../lib/billingPeriod.js";
import {
  ENTITLEMENT_REGISTRY,
  getDefaultEntitlements,
} from "../../../lib/entitlements/registry.js";
import { resolveAllEntitlements } from "../../../lib/entitlements/entitlement.service.js";
import {
  getUsageSummary,
  grantCredits,
} from "../../../lib/entitlements/usage.service.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import {
  sendStatusUpdateEmail,
  sendSubscriptionExtendedEmail,
  sendSubscriptionBlockedEmail,
  sendSubscriptionUnblockedEmail,
} from "../../email/index.js";
import {
  subscriptionStateWhere,
  expiringWhere,
} from "../tenant/sradmin.tenant.service.js";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const DAY_MS = 86_400_000;
const addDays = (date, n) => new Date(new Date(date).getTime() + n * DAY_MS);

const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : null;

const notFound = (what = "Tenant") =>
  AuthError.fromCode(ACCESS_CODES.NOT_FOUND, `${what} not found`);
const conflict = (code, message, details = null) =>
  new AuthError(message, 409, code, details);
const invalid = (message, details = null) =>
  new AuthError(message, 422, ACCESS_CODES.INVALID_ARGUMENT, details);

const TENANT_SELECT = {
  id: true,
  tenantName: true,
  email: true,
  accountStatus: true,
  onboardingStatus: true,
  deletedAt: true,
};

const PLAN_SELECT = {
  id: true,
  name: true,
  planType: true,
  status: true,
  monthlyPrice: true,
  quarterlyPrice: true,
  annualPrice: true,
};

// Explicit allow-list: merchant gateway secrets on this row are never selected.
const SUB_CORE = {
  tenantId: true,
  planId: true,
  currentPlan: true,
  billingCycle: true,
  subscriptionStatus: true,
  planSource: true,
  moneyReceived: true,
  planPeriodStart: true,
  planPeriodEnd: true,
  graceEndsAt: true,
  gracePeriodDays: true,
  cancelRequestedAt: true,
  autopayStatus: true,
  autopayMethod: true,
  subscriptionBlockedAt: true,
  subscriptionBlockReason: true,
  pendingPlanId: true,
  pendingBillingCycle: true,
  pendingPlanAssignedAt: true,
  pendingPlanAssignedBy: true,
  updatedAt: true,
};
const PLAN_BRIEF = { select: { id: true, name: true, planType: true } };
const SUB_WITH_PLAN = {
  ...SUB_CORE,
  plan: PLAN_BRIEF,
  pendingPlan: PLAN_BRIEF,
};
const SUB_DETAIL = {
  ...SUB_WITH_PLAN,
  planActivatedAt: true,
  dataDeletionDate: true,
  graceDebtDays: true,
  graceDebtPlanPrice: true,
  cancellationReason: true,
  customLimitsOverride: true,
  razorpaySubscriptionId: true,
  subscriptionBlockedBy: true,
  createdAt: true,
};

const audit = (actor, meta, tenant, action, description, metadata = {}) =>
  logAdminAction(actor, meta, {
    action,
    module: "BILLING",
    description,
    targetId: tenant.id,
    targetType: "TenantSubscription",
    targetName: tenant.tenantName,
    tenantId: tenant.id,
    metadata,
  });

// Emails are queued and non-throwing; this also guards against template errors.
const notify = async (fn, to, payload) => {
  if (!to) return;
  try {
    await fn(to, payload);
  } catch (err) {
    logger.warn("[sradmin.subscriptions] email failed", {
      error: err?.message,
    });
  }
};

const kick = (flag) => {
  if (!flag) return;
  try {
    kickCancelWorker();
  } catch (err) {
    logger.warn("[sradmin.subscriptions] could not kick cancel worker", {
      error: err?.message,
    });
  }
};

const diffObjects = (before = {}, after = {}) => {
  const out = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      out[key] = { from: before[key] ?? null, to: after[key] ?? null };
    }
  }
  return out;
};

// Locks the tenant row first, then returns it. Subscription locks always come second.
async function loadTenant(tx, tenantId) {
  await lockTenant(tx, tenantId);
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: TENANT_SELECT,
  });
  if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED)
    throw notFound();
  return tenant;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shaping
// ─────────────────────────────────────────────────────────────────────────────
function shapeSubscription(sub, now) {
  const s = sub ?? { subscriptionStatus: SUBSCRIPTION.NONE };
  const eff = effectiveSubscription(s, now);
  return {
    state: eff.inGrace ? SUBSCRIPTION_GRACE : eff.state,
    storedState: s.subscriptionStatus,
    inGrace: !!eff.inGrace,
    planId: sub?.planId ?? null,
    planName: sub?.plan?.name ?? sub?.currentPlan ?? null,
    planType: sub?.plan?.planType ?? null,
    billingCycle: sub?.billingCycle ?? null,
    planSource: sub?.planSource ?? null,
    moneyReceived: sub?.moneyReceived ?? false,
    periodStart: sub?.planPeriodStart ?? null,
    periodEnd: sub?.planPeriodEnd ?? null,
    noExpiry:
      s.subscriptionStatus === SUBSCRIPTION.ACTIVE && !sub?.planPeriodEnd,
    graceEndsAt: sub?.graceEndsAt ?? null,
    // Whole days past the period end while in grace (the "days at stake" for a late payer).
    graceDaysOverdue:
      eff.inGrace && sub?.planPeriodEnd
        ? Math.max(
            0,
            Math.ceil(
              (now.getTime() - new Date(sub.planPeriodEnd).getTime()) / DAY_MS,
            ),
          )
        : 0,
    graceDaysOverride: sub?.gracePeriodDays ?? null,
    cancelRequestedAt: sub?.cancelRequestedAt ?? null,
    // Staged for online payment; the live subscription above is untouched until the tenant pays.
    pendingPlan: sub?.pendingPlanId
      ? {
          planId: sub.pendingPlanId,
          planName: sub.pendingPlan?.name ?? null,
          planType: sub.pendingPlan?.planType ?? null,
          billingCycle: sub.pendingBillingCycle ?? null,
          assignedAt: sub.pendingPlanAssignedAt ?? null,
          assignedBy: sub.pendingPlanAssignedBy ?? null,
        }
      : null,
    autopay: {
      status: sub?.autopayStatus ?? "NOT_APPLICABLE",
      method: sub?.autopayMethod ?? null,
    },
    block:
      s.subscriptionStatus === SUBSCRIPTION.BLOCKED
        ? {
            blockedAt: sub.subscriptionBlockedAt,
            reason: sub.subscriptionBlockReason,
            paidThrough: eff.paidThrough,
          }
        : null,
  };
}

async function loadSummary(tenantId, now = new Date()) {
  const sub = await prisma.tenantSubscription.findUnique({
    where: { tenantId },
    select: SUB_WITH_PLAN,
  });
  return shapeSubscription(sub, now);
}

// ─────────────────────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────────────────────
export const listSubscriptionsService = async (q) => {
  const now = new Date();

  // The B4 helpers are written from the Tenant side, so they sit under `tenant`.
  const tenantAnd = [{ accountStatus: { not: ACCOUNT.DELETED } }]; // [D27]
  if (q.subscription)
    tenantAnd.push(subscriptionStateWhere(q.subscription, now));
  if (q.expiringWithinDays)
    tenantAnd.push(expiringWhere(q.expiringWithinDays, now));
  if (q.search) {
    const contains = { contains: q.search, mode: "insensitive" };
    tenantAnd.push({
      OR: [
        { tenantName: contains },
        { email: contains },
        { username: contains },
      ],
    });
  }

  const where = {
    tenant: { AND: tenantAnd },
    ...(q.planId && { planId: q.planId }),
    ...(q.planSource && { planSource: q.planSource }),
  };

  const orderBy =
    q.sortBy === "planPeriodEnd"
      ? { planPeriodEnd: { sort: q.sortOrder, nulls: "last" } }
      : { updatedAt: q.sortOrder };

  const [rows, total] = await prisma.$transaction([
    prisma.tenantSubscription.findMany({
      where,
      orderBy,
      skip: (q.page - 1) * q.limit,
      take: q.limit,
      select: {
        ...SUB_WITH_PLAN,
        customLimitsOverride: true,
        tenant: {
          select: {
            id: true,
            tenantName: true,
            email: true,
            accountStatus: true,
            onboardingStatus: true,
          },
        },
      },
    }),
    prisma.tenantSubscription.count({ where }),
  ]);

  const items = rows.map((row) => ({
    tenant: row.tenant,
    subscription: shapeSubscription(row, now),
    hasCustomLimits: Object.keys(row.customLimitsOverride ?? {}).length > 0,
    updatedAt: row.updatedAt,
  }));

  return {
    items,
    pagination: {
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit),
    },
  };
};

export const getSubscriptionDetailService = async (tenantId) => {
  const now = new Date();
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, deletedAt: null },
    select: {
      id: true,
      tenantName: true,
      email: true,
      phone: true,
      createdAt: true,
      accountStatus: true,
      onboardingStatus: true,
    },
  });
  if (!tenant) throw notFound();

  const [sub, addOns, payments, invoices, settings] = await Promise.all([
    prisma.tenantSubscription.findUnique({
      where: { tenantId },
      select: SUB_DETAIL,
    }),
    prisma.tenantAddOn.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      include: {
        addOn: {
          select: {
            id: true,
            name: true,
            key: true,
            type: true,
            billingCycle: true,
            price: true,
            entitlementKey: true,
            entitlementValue: true,
            plans: {
              select: { id: true, name: true },
            },
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        purchaseType: true,
        planName: true,
        totalAmount: true,
        refundedAmount: true,
        status: true,
        source: true,
        paymentMethod: true,
        offlineMethod: true,
        offlineReference: true,
        flag: true,
        flagNote: true,
        paidAt: true,
        createdAt: true,
      },
    }),
    prisma.invoice.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        invoiceNumber: true,
        purchaseType: true,
        planName: true,
        amount: true,
        billingCycle: true,
        status: true,
        billingPeriodStart: true,
        billingPeriodEnd: true,
        createdAt: true,
      },
    }),
    getAccessSettings({ db: prisma }),
  ]);

  // The detail view must survive an engine hiccup.
  // Superadmin can view and grant all active catalog add-ons, with plan compatibility flagged.
  const [entitlements, usage, availableAddOns] = await Promise.all([
    resolveAllEntitlements(tenantId).catch((e) => {
      logger.warn("[sradmin.subscriptions] resolveAllEntitlements failed", {
        error: e?.message,
      });
      return null;
    }),
    getUsageSummary(tenantId).catch((e) => {
      logger.warn("[sradmin.subscriptions] getUsageSummary failed", {
        error: e?.message,
      });
      return null;
    }),
    prisma.planAddOn
      .findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          key: true,
          type: true,
          billingCycle: true,
          price: true,
          entitlementKey: true,
          entitlementValue: true,
          plans: {
            select: { id: true, name: true },
          },
        },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      })
      .catch((e) => {
        logger.warn("[sradmin.subscriptions] availableAddOns query failed", {
          error: e?.message,
        });
        return [];
      }),
  ]);

  const shapedAvailableAddOns = (availableAddOns || []).map((addon) => {
    const meta = ENTITLEMENT_REGISTRY[addon.entitlementKey] || {};
    const isAllowedForPlan = Boolean(
      sub?.planId && addon.plans?.some((p) => p.id === sub.planId),
    );
    return {
      ...addon,
      entitlementLabel: meta.label || addon.name,
      entitlementUnit: meta.unit || "",
      isAllowedForPlan,
    };
  });

  const shapedActiveAddOns = (addOns || []).map((row) => {
    const meta = row.addOn
      ? ENTITLEMENT_REGISTRY[row.addOn.entitlementKey] || {}
      : {};
    const isAllowedForPlan = Boolean(
      sub?.planId && row.addOn?.plans?.some((p) => p.id === sub.planId),
    );
    return {
      ...row,
      addOn: row.addOn
        ? {
            ...row.addOn,
            entitlementLabel: meta.label || row.addOn.name,
            entitlementUnit: meta.unit || "",
            isAllowedForPlan,
          }
        : null,
    };
  });

  const subscription = {
    ...shapeSubscription(sub, now),
    planActivatedAt: sub?.planActivatedAt ?? null,
    dataDeletionDate: sub?.dataDeletionDate ?? null,
    graceDebtDays: sub?.graceDebtDays ?? 0,
    graceDebtPlanPrice: sub?.graceDebtPlanPrice ?? null, // paise
    cancellationReason: sub?.cancellationReason ?? null,
    customLimitsOverride: sub?.customLimitsOverride ?? {},
    razorpaySubscriptionId: sub?.razorpaySubscriptionId ?? null,
    blockedBy: sub?.subscriptionBlockedBy ?? null,
  };

  return {
    tenant,
    subscription,
    effectiveGraceDays: sub?.gracePeriodDays ?? settings.defaultGraceDays,
    addOns: shapedActiveAddOns,
    availableAddOnsForPlan: shapedAvailableAddOns,
    entitlements,
    usage,
    recentPayments: payments,
    recentInvoices: invoices,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Assign plan (§3.3)
// ─────────────────────────────────────────────────────────────────────────────
function assertAssignableTenant(tenant) {
  if (tenant.accountStatus === ACCOUNT.BLOCKED) {
    throw conflict(
      "ACCOUNT_BLOCKED",
      "This account is blocked. Unblock it before assigning a plan.",
    );
  }
  if (tenant.onboardingStatus === "PENDING") {
    throw conflict(
      "ACCOUNT_NOT_OPERATIONAL",
      "This tenant has not finished signup, so a plan cannot be assigned yet.",
    );
  }
}

// A blocked subscription must be unblocked by an admin before any plan is assigned to it.
function assertSubscriptionAssignable(storedStatus) {
  if (storedStatus === SUBSCRIPTION.BLOCKED) {
    throw conflict(
      "SUBSCRIPTION_BLOCKED",
      "This subscription is blocked. Unblock it before assigning a plan.",
    );
  }
}

const CYCLE_PRICE_FIELD = {
  MONTHLY: "monthlyPrice",
  QUARTERLY: "quarterlyPrice",
  ANNUAL: "annualPrice",
};

function assertAssignablePlan(plan, cycle, currentPlanId = null) {
  if (!plan) throw notFound("Plan");
  if (plan.status === "ARCHIVED") {
    throw conflict(
      "PLAN_NOT_ASSIGNABLE",
      `Plan "${plan.name}" is archived and cannot be assigned.`,
    );
  }
  // A deprecated plan is assignable only to a tenant already on it (offline renewal of a grandfathered tenant).
  if (plan.status === "INACTIVE" && plan.id !== currentPlanId) {
    throw conflict(
      "PLAN_NOT_ASSIGNABLE",
      `Plan "${plan.name}" is deprecated. It can only be assigned to a tenant that is already on it.`,
    );
  }
  // CUSTOM plans are reusable templates: any tenant may be assigned one by a SuperAdmin.
  const price = plan[CYCLE_PRICE_FIELD[cycle]];
  if (cycle !== "MONTHLY" && !(price > 0)) {
    throw invalid(
      `Plan "${plan.name}" has no ${cycle.toLowerCase()} price. Choose a cycle it offers.`,
    );
  }
}

// "Deduct grace days": only when the tenant is in grace right now. Otherwise the typed date stands.
async function graceDeduction(db, tenantId, end, now) {
  if (!end) {
    throw invalid(
      "Deducting grace days needs an end date. Choose a date, or forgive the days.",
    );
  }
  const sub = await db.tenantSubscription.findUnique({
    where: { tenantId },
    select: {
      subscriptionStatus: true,
      planPeriodEnd: true,
      graceEndsAt: true,
    },
  });
  const oldEnd = sub?.planPeriodEnd ? new Date(sub.planPeriodEnd) : null;
  const inGrace =
    sub?.subscriptionStatus === SUBSCRIPTION.ACTIVE &&
    oldEnd &&
    oldEnd <= now &&
    sub.graceEndsAt &&
    new Date(sub.graceEndsAt) > now;
  if (!inGrace) return { periodEnd: end, days: 0 };

  const days = Math.ceil((now.getTime() - oldEnd.getTime()) / DAY_MS);
  const adjusted = addDays(end, -days);
  if (adjusted <= now) {
    throw invalid(
      `Deducting ${days} overdue day(s) would put the end date in the past. Choose a later end date, or forgive the days.`,
    );
  }
  return { periodEnd: adjusted, days };
}

const cancelIntent = (intentId) =>
  prisma.subscriptionIntent
    .updateMany({
      where: { id: intentId, status: "PENDING" },
      data: { status: "CANCELLED" },
    })
    .catch(() => {});

const ASSIGNMENT_MODE = {
  COMPLIMENTARY: "COMPLIMENTARY",
  PAID_OFFLINE: "PAID_OFFLINE",
  REQUIRE_ONLINE_PAYMENT: "REQUIRE_ONLINE_PAYMENT",
};

const CLEAR_PENDING = {
  pendingPlanId: null,
  pendingBillingCycle: null,
  pendingPlanAssignedAt: null,
  pendingPlanAssignedBy: null,
};

// Default period length comes from addCycleDuration (lib/billingPeriod.js): UTC, month-end clamping.

// Mode 3: stage the plan. The live subscription, onboarding status and money state stay untouched.
async function stagePlanForOnlinePayment(tenantId, input, actor, meta, now) {
  const cycle = input.billingCycle;

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    assertAssignableTenant(tenant);
    // The row must exist before it is locked, so the lock and the reads below see it.
    await tx.tenantSubscription.createMany({
      data: [{ tenantId }],
      skipDuplicates: true,
    });
    await lockSubscription(tx, tenantId);

    const plan = await tx.subscriptionPlan.findUnique({
      where: { id: input.planId },
      select: PLAN_SELECT,
    });
    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        planId: true,
        subscriptionStatus: true,
        pendingPlanId: true,
        pendingBillingCycle: true,
        autopayStatus: true,
        pendingPlan: { select: { name: true } },
      },
    });

    assertAssignablePlan(plan, cycle, cur?.planId);
    if (plan.status !== "ACTIVE") {
      throw conflict(
        "PLAN_NOT_ASSIGNABLE",
        `Plan "${plan.name}" is not active, so the tenant cannot pay for it online.`,
      );
    }
    if (!(plan[CYCLE_PRICE_FIELD[cycle]] > 0)) {
      throw invalid(
        `Plan "${plan.name}" has no ${cycle.toLowerCase()} price, so there is nothing to pay online.`,
      );
    }
    assertSubscriptionAssignable(cur?.subscriptionStatus);

    const pending = {
      pendingPlanId: plan.id,
      pendingBillingCycle: cycle,
      pendingPlanAssignedAt: now,
      pendingPlanAssignedBy: String(actor.id),
    };
    await tx.tenantSubscription.update({ where: { tenantId }, data: pending });

    return { tenant, plan, cur };
  });

  const { tenant, plan, cur } = out;

  const warnings = [];
  if (["ENABLED", "PAUSED"].includes(cur?.autopayStatus)) {
    warnings.push(
      "This tenant has a live AutoPay mandate. They must cancel AutoPay before they can pay for the staged plan online.",
    );
  }

  await audit(
    actor,
    meta,
    tenant,
    "PLAN_ASSIGNMENT_STAGED",
    `Staged plan "${plan.name}" (${cycle}) for online payment by "${tenant.tenantName}"`,
    {
      reason: input.reason ?? null,
      assignmentMode: ASSIGNMENT_MODE.REQUIRE_ONLINE_PAYMENT,
      planId: plan.id,
      planName: plan.name,
      billingCycle: cycle,
      replacedPendingPlanId: cur?.pendingPlanId ?? null,
      replacedPendingPlan: cur?.pendingPlan?.name ?? null,
      replacedPendingCycle: cur?.pendingBillingCycle ?? null,
      currentStatus: cur?.subscriptionStatus ?? SUBSCRIPTION.NONE,
    },
  );

  return {
    assignmentMode: ASSIGNMENT_MODE.REQUIRE_ONLINE_PAYMENT,
    activated: false,
    subscription: await loadSummary(tenantId),
    payment: null,
    invoice: null,
    graceDaysDeducted: 0,
    replacedSubscriptionBlock: false,
    mandatesQueuedForCancel: 0,
    forgivenGraceDebtDays: 0,
    warnings,
  };
}

export const assignPlanService = async (tenantId, input, actor, meta = {}) => {
  const now = new Date();
  const mode = input.assignmentMode;
  const cycle = input.billingCycle;

  if (mode === ASSIGNMENT_MODE.REQUIRE_ONLINE_PAYMENT) {
    return stagePlanForOnlinePayment(tenantId, input, actor, meta, now);
  }

  // Modes 1 and 2 activate now. Admin override beats noExpiry; with neither, default from the cycle.
  const periodEndSource = input.noExpiry
    ? "NO_EXPIRY"
    : input.periodEnd
      ? "MANUAL"
      : "CYCLE_DEFAULT";
  let periodEnd = input.noExpiry
    ? null
    : input.periodEnd
      ? new Date(input.periodEnd)
      : addCycleDuration(now, cycle); // "Deduct grace days" may shorten it below
  let graceDaysDeducted = 0;
  const warnings = [];
  if (periodEnd && periodEnd <= now)
    throw invalid("The end date must be in the future");

  let kind; // "PAID" | "FREE"
  let tenant;
  let plan;
  let prev;
  let payment = null;
  let invoice = null;
  let mandatesQueued = 0;
  let forgivenDebtDays = 0;

  if (mode === ASSIGNMENT_MODE.PAID_OFFLINE) {
    kind = "PAID";

    // Pre-checks give clean errors. fulfillPayment re-checks everything under lock.
    tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_SELECT,
    });
    if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED)
      throw notFound();
    assertAssignableTenant(tenant);

    plan = await prisma.subscriptionPlan.findUnique({
      where: { id: input.planId },
      select: PLAN_SELECT,
    });
    const currentSub = await prisma.tenantSubscription.findUnique({
      where: { tenantId },
      select: { planId: true, subscriptionStatus: true },
    });
    assertSubscriptionAssignable(currentSub?.subscriptionStatus);
    assertAssignablePlan(plan, cycle, currentSub?.planId);
    if (
      input.payment.amountPaise == null &&
      !(plan[CYCLE_PRICE_FIELD[cycle]] > 0)
    ) {
      throw invalid(
        "This plan has no price for the chosen cycle. Enter the amount received.",
      );
    }

    prev = await prisma.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        subscriptionStatus: true,
        currentPlan: true,
        graceDebtDays: true,
      },
    });

    if (input.graceDebt === "DEDUCT") {
      const d = await graceDeduction(prisma, tenantId, periodEnd, now);
      periodEnd = d.periodEnd;
      graceDaysDeducted = d.days;
    }

    const ref = input.payment.reference.trim();
    const normalizedRef = ref.replace(/\s+/g, " ").toUpperCase();
    // Tenant-scoped idempotency key (cheque / UTR numbers can repeat across tenants).
    const razorpayPaymentId = `OFFLINE:${tenantId}:${normalizedRef}`;
    const duplicateError = () =>
      conflict(
        "DUPLICATE_PAYMENT_REFERENCE",
        `Reference "${ref}" was already recorded for this tenant.`,
      );

    const dup = await prisma.payment.findUnique({
      where: { razorpayPaymentId },
      select: { id: true },
    });
    if (dup) throw duplicateError();

    const { intent } = await createSubscriptionIntent({
      tenantId,
      purchaseType: "PLAN",
      planId: plan.id,
      billingCycle: cycle,
    });

    let result;
    try {
      result = await fulfillPayment({
        tenantId,
        intentId: intent.id,
        razorpayPaymentId,
        source: "OFFLINE",
        amountPaise: input.payment.amountPaise ?? null,
        paidAt: input.payment.paidAt ? new Date(input.payment.paidAt) : now,
        offlineMethod: input.payment.method,
        offlineReference: ref,
        recordedBy: String(actor.id),
        assignment: { periodEnd, graceDaysOverride: input.graceDays },
        meta: {
          actorType: "SUPER_ADMIN",
          actorId: String(actor.id),
          actorName: actor.name || actor.email || "Admin",
          actorEmail: actor.email ?? null,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });
    } catch (err) {
      await cancelIntent(intent.id);
      if (
        err?.code === "P2002" &&
        String(err.meta?.target ?? "").includes("razorpayPaymentId")
      ) {
        throw duplicateError();
      }
      throw err;
    }

    if (result.kind === "HANDLED") throw duplicateError();
    if (result.kind !== "FULFILLED") {
      await cancelIntent(intent.id);
      throw conflict(
        "PAYMENT_RECORDED_NOT_APPLIED",
        `The payment was recorded but the plan was not assigned (${result.flag}). ${result.flagNote ?? ""}`.trim(),
        { paymentId: result.payment?.id ?? null, flag: result.flag ?? null },
      );
    }

    payment = result.payment;
    invoice = result.invoice;
    mandatesQueued = result.cancelQueued ? 1 : 0; // fulfillPayment reports only whether any were queued

    // Grace-debt forgiveness, staged-plan clearing and onboarding completion now run inside
    // fulfillPayment's transaction, atomic with the payment and the activation.
    forgivenDebtDays = result.forgivenGraceDebtDays ?? 0;
  } else {
    kind = "FREE";
    const out = await runInTx(async (tx) => {
      const t = await loadTenant(tx, tenantId);
      assertAssignableTenant(t);
      await lockSubscription(tx, tenantId);

      const p = await tx.subscriptionPlan.findUnique({
        where: { id: input.planId },
        select: PLAN_SELECT,
      });
      const currentSub = await tx.tenantSubscription.findUnique({
        where: { tenantId },
        select: { planId: true, subscriptionStatus: true },
      });
      assertSubscriptionAssignable(currentSub?.subscriptionStatus);
      assertAssignablePlan(p, cycle, currentSub?.planId);

      const before = await tx.tenantSubscription.findUnique({
        where: { tenantId },
        select: {
          subscriptionStatus: true,
          currentPlan: true,
          graceDebtDays: true,
        },
      });

      if (input.graceDebt === "DEDUCT") {
        const d = await graceDeduction(tx, tenantId, periodEnd, now);
        periodEnd = d.periodEnd;
        graceDaysDeducted = d.days;
      }

      // Stop the live plan mandate first, otherwise it would keep charging the old plan.
      const stopped = await cancelPlanMandateForAssignment(tx, tenantId);
      await activatePlanAccess(
        tx,
        tenantId,
        {
          planId: p.id,
          planName: p.name,
          billingCycle: cycle,
          periodStart: now,
          periodEnd,
          planSource: PLAN_SOURCE.ADMIN_ASSIGNED,
          moneyReceived: false,
          graceDaysOverride: input.graceDays, // undefined keeps, null clears
        },
        now,
      );

      const cleared = await tx.tenantSubscription.updateMany({
        where: { tenantId, graceDebtDays: { gt: 0 } },
        data: { graceDebtDays: 0, graceDebtPlanPrice: null },
      });

      // A staged online-payment plan is superseded by this immediate assignment.
      await tx.tenantSubscription.updateMany({
        where: { tenantId, pendingPlanId: { not: null } },
        data: CLEAR_PENDING,
      });

      // Onboarding completes inside activatePlanAccess (first real activation).

      return {
        tenant: t,
        plan: p,
        before,
        stopped,
        forgiven: cleared.count > 0 ? (before?.graceDebtDays ?? 0) : 0,
      };
    });

    kick(out.stopped.postCommit?.kickCancelWorker);
    tenant = out.tenant;
    plan = out.plan;
    prev = out.before;
    mandatesQueued = out.stopped.cancels.length;
    forgivenDebtDays = out.forgiven;
  }

  const replacedBlock = prev?.subscriptionStatus === SUBSCRIPTION.BLOCKED;

  await audit(
    actor,
    meta,
    tenant,
    "PLAN_ASSIGNED",
    `Assigned plan "${plan.name}" (${cycle}) to "${tenant.tenantName}"${kind === "PAID" ? " with payment" : " without payment"}`,
    {
      reason: input.reason ?? null,
      planId: plan.id,
      planName: plan.name,
      billingCycle: cycle,
      assignmentMode: mode,
      periodEnd,
      periodEndSource,
      noExpiry: input.noExpiry,
      paymentReceived: mode === ASSIGNMENT_MODE.PAID_OFFLINE,
      housekeepingWarnings: warnings,
      paymentMethod: input.payment?.method ?? null,
      paymentReference: input.payment?.reference ?? null,
      amountPaise: payment?.totalAmount ?? null,
      paymentId: payment?.id ?? null,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      graceDays: input.graceDays === undefined ? "unchanged" : input.graceDays,
      previousStatus: prev?.subscriptionStatus ?? SUBSCRIPTION.NONE,
      previousPlan: prev?.currentPlan ?? null,
      graceDebt: input.graceDebt ?? "FORGIVE",
      graceDaysDeducted,
      replacedSubscriptionBlock: replacedBlock,
      mandatesQueuedForCancel: mandatesQueued,
      forgivenGraceDebtDays: forgivenDebtDays,
    },
  );

  await notify(sendStatusUpdateEmail, tenant.email, {
    tenantName: tenant.tenantName,
    ...(prev?.currentPlan ? { oldPlan: prev.currentPlan } : {}),
    newPlan: plan.name,
    newStatus: "ACTIVE",
    effectiveDate: fmtDate(now),
  });

  return {
    subscription: await loadSummary(tenantId),
    payment: payment
      ? {
          id: payment.id,
          totalAmount: payment.totalAmount,
          status: payment.status,
        }
      : null,
    invoice: invoice
      ? { id: invoice.id, invoiceNumber: invoice.invoiceNumber }
      : null,
    graceDaysDeducted,
    replacedSubscriptionBlock: replacedBlock,
    mandatesQueuedForCancel: mandatesQueued,
    forgivenGraceDebtDays: forgivenDebtDays,
    assignmentMode: mode,
    activated: true,
    warnings,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Clear a staged (pending) plan
// ─────────────────────────────────────────────────────────────────────────────
export const clearPendingPlanService = async (tenantId, actor, meta = {}) => {
  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        pendingPlanId: true,
        pendingBillingCycle: true,
        pendingPlanAssignedAt: true,
        pendingPlanAssignedBy: true,
        pendingPlan: { select: { id: true, name: true } },
      },
    });
    if (!cur?.pendingPlanId) {
      throw conflict(
        "NO_PENDING_PLAN",
        "This tenant has no staged plan to clear.",
      );
    }

    await tx.tenantSubscription.update({
      where: { tenantId },
      data: CLEAR_PENDING,
    });
    return { tenant, cur };
  });

  const { tenant, cur } = out;

  await audit(
    actor,
    meta,
    tenant,
    "PLAN_ASSIGNMENT_CLEARED",
    `Cleared staged plan "${cur.pendingPlan?.name ?? cur.pendingPlanId}" for "${tenant.tenantName}"`,
    {
      clearedPlanId: cur.pendingPlanId,
      clearedPlan: cur.pendingPlan?.name ?? null,
      clearedBillingCycle: cur.pendingBillingCycle,
      stagedAt: cur.pendingPlanAssignedAt,
      stagedBy: cur.pendingPlanAssignedBy,
    },
  );

  return { subscription: await loadSummary(tenantId) };
};

// ─────────────────────────────────────────────────────────────────────────────
// Extend paid period
// ─────────────────────────────────────────────────────────────────────────────
export const extendSubscriptionService = async (
  tenantId,
  input,
  actor,
  meta = {},
) => {
  const now = new Date();

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        subscriptionStatus: true,
        planPeriodEnd: true,
        currentPlan: true,
      },
    });
    if (!cur)
      throw conflict(
        "NO_SUBSCRIPTION",
        "This tenant has no subscription to extend.",
      );

    let newEnd;
    if (input.days != null) {
      // Count from the later of the current end and now, so the tenant gets N full days.
      const base =
        cur.planPeriodEnd && cur.planPeriodEnd > now ? cur.planPeriodEnd : now;
      newEnd = addDays(base, input.days);
    } else {
      newEnd = new Date(input.newPeriodEnd);
    }

    const res = await extendPeriod(tx, tenantId, { newPeriodEnd: newEnd }, now);
    return { tenant, cur, res, newEnd };
  });

  const { tenant, cur, res, newEnd } = out;
  const daysAdded =
    input.days ??
    Math.max(
      1,
      Math.ceil((newEnd.getTime() - cur.planPeriodEnd.getTime()) / DAY_MS),
    );

  await audit(
    actor,
    meta,
    tenant,
    "SUBSCRIPTION_EXTENDED",
    `Extended "${tenant.tenantName}" paid period by ${daysAdded} day(s)`,
    {
      reason: input.reason ?? null,
      daysAdded,
      previousPeriodEnd: cur.planPeriodEnd,
      newPeriodEnd: newEnd,
      status: res.before,
      staysBlocked: res.before === SUBSCRIPTION.BLOCKED,
    },
  );

  await notify(sendSubscriptionExtendedEmail, tenant.email, {
    tenantName: tenant.tenantName,
    planName: cur.currentPlan ?? "your plan",
    daysAdded,
    newPeriodEnd: fmtDate(newEnd),
    reason: input.reason || "Extended by the SudoReply team",
  });

  return {
    subscription: await loadSummary(tenantId),
    daysAdded,
    previousPeriodEnd: cur.planPeriodEnd,
    newPeriodEnd: newEnd,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Grace (lengthen only)
// ─────────────────────────────────────────────────────────────────────────────
export const setGraceService = async (
  tenantId,
  { days, reason },
  actor,
  meta = {},
) => {
  const now = new Date();

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { gracePeriodDays: true },
    });
    const settings = await getAccessSettings({ db: tx });
    const res = await setGraceDays(tx, tenantId, { days }, now);
    return {
      tenant,
      res,
      previousDays: cur?.gracePeriodDays ?? settings.defaultGraceDays,
      defaultGraceDays: settings.defaultGraceDays,
    };
  });

  const sub = out.res.subscription;

  await audit(
    actor,
    meta,
    out.tenant,
    "SUBSCRIPTION_GRACE_UPDATED",
    `Set grace for "${out.tenant.tenantName}" to ${days} day(s)`,
    {
      reason: reason ?? null,
      previousDays: out.previousDays,
      newDays: days,
      platformDefault: out.defaultGraceDays,
      graceEndsAt: sub.graceEndsAt,
      statusBefore: out.res.before,
      statusAfter: sub.subscriptionStatus,
    },
  );

  return {
    graceDaysOverride: sub.gracePeriodDays,
    graceEndsAt: sub.graceEndsAt,
    status: sub.subscriptionStatus,
    subscription: await loadSummary(tenantId),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// Block / unblock subscription
// ─────────────────────────────────────────────────────────────────────────────
export const blockSubscriptionService = async (
  tenantId,
  { reason },
  actor,
  meta = {},
) => {
  const now = new Date();

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);
    const res = await cascadeSubscriptionBlock(
      tx,
      tenantId,
      { reason, actorId: actor.id },
      now,
    );
    return { tenant, res };
  });

  const { tenant, res } = out;
  const sub = res.subscription;
  kick(res.postCommit?.kickCancelWorker);

  await audit(
    actor,
    meta,
    tenant,
    "SUBSCRIPTION_BLOCKED",
    `Blocked subscription of "${tenant.tenantName}"`,
    {
      reason: sub.subscriptionBlockReason,
      previousStatus: res.before,
      planName: sub.currentPlan,
      paidThrough: sub.planPeriodEnd,
      mandatesQueuedForCancel: res.cancels.length,
    },
  );

  await notify(sendSubscriptionBlockedEmail, tenant.email, {
    tenantName: tenant.tenantName,
    planName: sub.currentPlan ?? "your plan",
    reason: sub.subscriptionBlockReason,
    paidThrough: fmtDate(sub.planPeriodEnd),
  });

  return {
    subscription: await loadSummary(tenantId),
    mandatesQueuedForCancel: res.cancels.length,
  };
};

export const unblockSubscriptionService = async (
  tenantId,
  { reason } = {},
  actor,
  meta = {},
) => {
  const now = new Date();

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { subscriptionBlockReason: true, subscriptionBlockedAt: true },
    });
    const res = await unblockSubscription(tx, tenantId, now);
    return { tenant, cur, res };
  });

  const { tenant, cur, res } = out;
  const sub = res.subscription;

  await audit(
    actor,
    meta,
    tenant,
    "SUBSCRIPTION_UNBLOCKED",
    `Unblocked subscription of "${tenant.tenantName}" (now ${res.to})`,
    {
      reason: reason ?? null,
      blockReason: cur?.subscriptionBlockReason ?? null,
      blockedAt: cur?.subscriptionBlockedAt ?? null,
      resultingStatus: res.to,
      paidThrough: sub.planPeriodEnd,
      mandateRestored: false, // a cancelled mandate is never restored
    },
  );

  await notify(sendSubscriptionUnblockedEmail, tenant.email, {
    tenantName: tenant.tenantName,
    planName: sub.currentPlan ?? "your plan",
    status: res.to,
    paidThrough: fmtDate(sub.planPeriodEnd),
  });

  return { status: res.to, subscription: await loadSummary(tenantId) };
};

// ─────────────────────────────────────────────────────────────────────────────
// Limits override
// ─────────────────────────────────────────────────────────────────────────────
export const updateLimitsService = async (
  tenantId,
  { limits, reason },
  actor,
  meta = {},
) => {
  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { customLimitsOverride: true },
    });
    if (!cur) {
      throw conflict(
        "NO_SUBSCRIPTION",
        "This tenant has no subscription to override limits on.",
      );
    }

    const changes = diffObjects(cur.customLimitsOverride ?? {}, limits);
    if (Object.keys(changes).length === 0) {
      return { tenant, changes, after: cur.customLimitsOverride ?? {} };
    }
    const updated = await tx.tenantSubscription.update({
      where: { tenantId },
      data: { customLimitsOverride: limits },
      select: { customLimitsOverride: true },
    });
    return { tenant, changes, after: updated.customLimitsOverride ?? {} };
  });

  const changed = Object.keys(out.changes).length > 0;
  if (changed) {
    await audit(
      actor,
      meta,
      out.tenant,
      "SUBSCRIPTION_LIMITS_UPDATED",
      `Updated custom limit overrides for "${out.tenant.tenantName}"`,
      { reason: reason ?? null, changes: out.changes },
    );
  }
  return { changed, customLimitsOverride: out.after, changes: out.changes };
};

// ─────────────────────────────────────────────────────────────────────────────
// Add-on grant / revoke
// ─────────────────────────────────────────────────────────────────────────────
export const grantAddOnService = async (
  tenantId,
  { addOnId, quantity, expiresAt, reason },
  actor,
  meta = {},
) => {
  const now = new Date();
  const expires = expiresAt ? new Date(expiresAt) : null;
  if (expires && expires <= now)
    throw invalid("expiresAt must be in the future");

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    // Design §8.4: a grant needs an ACTIVE or TRIALING subscription.
    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        planId: true,
        subscriptionStatus: true,
        planSource: true,
        planPeriodEnd: true,
        graceEndsAt: true,
      },
    });
    const eff = effectiveSubscription(
      cur ?? { subscriptionStatus: SUBSCRIPTION.NONE },
      now,
    );
    const grantable =
      cur &&
      [SUBSCRIPTION.ACTIVE, SUBSCRIPTION.TRIALING].includes(
        cur.subscriptionStatus,
      ) &&
      eff.state !== SUBSCRIPTION.EXPIRED;
    if (!grantable) {
      throw conflict(
        "SUBSCRIPTION_NOT_ACTIVE",
        "Add-ons can only be granted while the subscription is active or trialing. Assign a plan first.",
        { status: eff.state },
      );
    }

    const addOn = await tx.planAddOn.findUnique({
      where: { id: addOnId },
      include: { plans: { select: { id: true, name: true } } },
    });
    if (!addOn) throw notFound("Add-on");
    if (!addOn.isActive)
      throw conflict("ADDON_INACTIVE", `Add-on "${addOn.name}" is inactive.`);

    const isPlanAddOn = Boolean(
      cur?.planId && addOn.plans?.some((p) => p.id === cur.planId),
    );

    // One-time top-up: credits go straight into the perpetual pool (no TenantAddOn row).
    if (addOn.type === "ONE_TIME_TOPUP") {
      if (expires)
        throw invalid("Top-up credits never expire. Remove expiresAt.");
      const problem = topUpProblem(addOn, quantity);
      if (problem) {
        throw conflict(
          "ADDON_MISCONFIGURED",
          `Top-up "${addOn.name}" cannot be granted: ${problem}`,
        );
      }
      const amount = extractAddOnUnits(addOn) * quantity;
      const credits = await grantCredits(
        tenantId,
        addOn.entitlementKey,
        amount,
        tx,
      );
      return {
        kind: "TOPUP",
        tenant,
        addOn,
        amount,
        credits,
        isPlanAddOn,
        tenantPlanId: cur?.planId ?? null,
      };
    }

    const existing = await tx.tenantAddOn.findFirst({
      where: {
        tenantId,
        addOnId,
        status: ADDON_STATUS.ACTIVE,
        source: "ADMIN_GRANT",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });
    if (existing) {
      throw conflict(
        "ADDON_ALREADY_GRANTED",
        "An active admin grant of this add-on already exists. Revoke it first.",
      );
    }

    // setAddOnStatus needs an end date, so an "until revoked" grant is a direct row write.
    // The entitlement resolver treats a null expiresAt as running until revoked.
    const row = await tx.tenantAddOn.create({
      data: {
        tenantId,
        addOnId,
        quantity,
        status: ADDON_STATUS.ACTIVE,
        source: "ADMIN_GRANT",
        startsAt: now,
        expiresAt: expires,
        grantedBy: String(actor.id),
      },
    });
    return {
      kind: "RECURRING",
      tenant,
      addOn,
      row,
      isPlanAddOn,
      tenantPlanId: cur?.planId ?? null,
    };
  });

  const { kind, tenant, addOn } = out;

  await audit(
    actor,
    meta,
    tenant,
    "SUBSCRIPTION_ADDON_GRANTED",
    `Granted ${kind === "TOPUP" ? "top-up" : "add-on"} "${addOn.name}" x${quantity} to "${tenant.tenantName}"`,
    {
      reason: reason ?? null,
      kind,
      tenantAddOnId: out.row?.id ?? null,
      addOnId,
      addOnKey: addOn.key,
      entitlementKey: addOn.entitlementKey,
      entitlementValue: addOn.entitlementValue,
      quantity,
      expiresAt: expires,
      creditsAdded: out.amount ?? null,
      creditPool: out.credits ?? null,
      isPlanAddOn: out.isPlanAddOn,
      tenantPlanId: out.tenantPlanId,
    },
  );

  const addOnMeta = ENTITLEMENT_REGISTRY[addOn.entitlementKey] || {};
  const addOnInfo = {
    id: addOn.id,
    name: addOn.name,
    key: addOn.key,
    entitlementKey: addOn.entitlementKey,
    entitlementValue: addOn.entitlementValue,
    entitlementLabel: addOnMeta.label || addOn.name,
    entitlementUnit: addOnMeta.unit || "",
    isPlanAddOn: out.isPlanAddOn,
  };
  return kind === "TOPUP"
    ? {
        kind,
        addOn: addOnInfo,
        credits: out.credits,
        isPlanAddOn: out.isPlanAddOn,
      }
    : {
        kind,
        tenantAddOn: out.row,
        addOn: addOnInfo,
        isPlanAddOn: out.isPlanAddOn,
      };
};

export const revokeAddOnService = async (
  tenantId,
  tenantAddOnId,
  { reason },
  actor,
  meta = {},
) => {
  const now = new Date();

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);

    const found = await tx.tenantAddOn.findFirst({
      where: { id: tenantAddOnId, tenantId },
      include: { addOn: { select: { id: true, name: true, key: true } } },
    });
    if (!found) throw notFound("Tenant add-on");
    if (found.source !== "ADMIN_GRANT") {
      throw conflict(
        "ADDON_NOT_REVOCABLE",
        "Only admin-granted add-ons can be revoked here. Purchased add-ons are cancelled by the tenant.",
      );
    }
    if (found.status !== ADDON_STATUS.ACTIVE) {
      throw conflict(
        "ADDON_NOT_ACTIVE",
        `This add-on is already ${found.status.toLowerCase()}.`,
      );
    }

    await setAddOnStatus(
      tx,
      found.id,
      ADDON_STATUS.REVOKED,
      { actorId: String(actor.id), strict: true },
      now,
    );
    const row = await tx.tenantAddOn.findUnique({
      where: { id: found.id },
      include: { addOn: { select: { id: true, name: true, key: true } } },
    });
    return { tenant, row };
  });

  await audit(
    actor,
    meta,
    out.tenant,
    "SUBSCRIPTION_ADDON_REVOKED",
    `Revoked granted add-on "${out.row.addOn.name}" from "${out.tenant.tenantName}"`,
    {
      reason: reason ?? null,
      tenantAddOnId: out.row.id,
      addOnId: out.row.addOn.id,
      addOnKey: out.row.addOn.key,
    },
  );

  return { tenantAddOn: out.row };
};

// ─────────────────────────────────────────────────────────────────────────────
// Migrate a subscriber to another plan (deprecation workflow)
// Keeps the paid period and charges nothing. Only the plan (and later price) changes.
// ─────────────────────────────────────────────────────────────────────────────
const LIVE_MANDATE_STATES = ["PENDING", "ENABLED", "PAUSED"];
const MIGRATABLE_SOURCES = [PLAN_SOURCE.PURCHASE, PLAN_SOURCE.ADMIN_ASSIGNED];
const PLAN_WITH_ENTITLEMENTS = { ...PLAN_SELECT, entitlements: true };

function entitlementChanges(fromEnt, toEnt) {
  const defaults = getDefaultEntitlements();
  const a = { ...defaults, ...(fromEnt ?? {}) };
  const b = { ...defaults, ...(toEnt ?? {}) };
  const norm = (v) => (Array.isArray(v) ? [...v].sort() : v);
  const out = [];
  for (const [key, meta] of Object.entries(ENTITLEMENT_REGISTRY)) {
    const from = a[key];
    const to = b[key];
    if (JSON.stringify(norm(from)) === JSON.stringify(norm(to))) continue;
    let reduced = false;
    if (meta.type === "INT") {
      const f = from === -1 ? Infinity : from;
      const t = to === -1 ? Infinity : to;
      reduced = t < f;
    } else if (meta.type === "BOOLEAN") {
      reduced = from === true && to !== true;
    } else if (meta.type === "STRING_ARRAY") {
      reduced = (from ?? []).some((v) => !(to ?? []).includes(v));
    }
    out.push({ key, from, to, reduced });
  }
  return out;
}

function migrationRefusal(sub, eff) {
  const stored = sub?.subscriptionStatus ?? SUBSCRIPTION.NONE;
  if (stored === SUBSCRIPTION.TRIALING) {
    return "Trial subscriptions are not migrated. Use Assign plan, or wait for the trial to end.";
  }
  if (stored === SUBSCRIPTION.BLOCKED) {
    return "This subscription is blocked. Unblock it first, or use Assign plan.";
  }
  if (stored === SUBSCRIPTION.NONE) {
    return "This tenant has no subscription. Use Assign plan.";
  }
  return "The paid period has ended. Use Assign plan to put this tenant on the new plan.";
}

// Shared by the preview and the real run. `db` is prisma for a preview, or the locked tx.
async function prepareMigration(db, tenant, input, now) {
  assertAssignableTenant(tenant);

  const sub = await db.tenantSubscription.findUnique({
    where: { tenantId: tenant.id },
    select: {
      planId: true,
      currentPlan: true,
      billingCycle: true,
      subscriptionStatus: true,
      planSource: true,
      moneyReceived: true,
      planPeriodStart: true,
      planPeriodEnd: true,
      graceEndsAt: true,
      gracePeriodDays: true,
      autopayStatus: true,
      customLimitsOverride: true,
    },
  });
  const eff = effectiveSubscription(
    sub ?? { subscriptionStatus: SUBSCRIPTION.NONE },
    now,
  );
  if (
    !sub ||
    sub.subscriptionStatus !== SUBSCRIPTION.ACTIVE ||
    eff.state !== SUBSCRIPTION.ACTIVE ||
    eff.inGrace
  ) {
    throw conflict("SUBSCRIPTION_NOT_MIGRATABLE", migrationRefusal(sub, eff));
  }
  if (!MIGRATABLE_SOURCES.includes(sub.planSource)) {
    throw conflict(
      "SUBSCRIPTION_NOT_MIGRATABLE",
      "This subscription cannot be migrated. Use Assign plan.",
    );
  }

  const to = await db.subscriptionPlan.findUnique({
    where: { id: input.planId },
    select: PLAN_WITH_ENTITLEMENTS,
  });
  if (!to) throw notFound("Plan");
  if (to.id === sub.planId) {
    throw conflict("SAME_PLAN", "The tenant is already on this plan.");
  }
  if (to.status !== "ACTIVE") {
    throw conflict(
      "PLAN_NOT_ASSIGNABLE",
      `Plan "${to.name}" is not active. Tenants can only be migrated to an active plan.`,
    );
  }
  // CUSTOM plans are reusable templates: any tenant may be migrated onto one by a SuperAdmin.

  const cycle = input.billingCycle ?? sub.billingCycle;
  if (!CYCLE_PRICE_FIELD[cycle])
    throw invalid("Choose a billing cycle for the new plan.");
  const newPricePaise = to[CYCLE_PRICE_FIELD[cycle]];
  if (!(newPricePaise > 0)) {
    throw invalid(
      `Plan "${to.name}" has no ${cycle.toLowerCase()} price. Choose a cycle it offers.`,
    );
  }

  const from = sub.planId
    ? await db.subscriptionPlan.findUnique({
        where: { id: sub.planId },
        select: PLAN_WITH_ENTITLEMENTS,
      })
    : null;
  const oldPricePaise = from?.[CYCLE_PRICE_FIELD[sub.billingCycle]] ?? null;
  const willCancelMandate = LIVE_MANDATE_STATES.includes(sub.autopayStatus);

  return {
    sub,
    to,
    cycle,
    newPricePaise,
    oldPricePaise,
    willCancelMandate,
    preview: {
      tenant: { id: tenant.id, tenantName: tenant.tenantName },
      from: {
        planId: sub.planId,
        planName: sub.currentPlan ?? from?.name ?? null,
        billingCycle: sub.billingCycle,
        pricePaise: oldPricePaise,
      },
      to: {
        planId: to.id,
        planName: to.name,
        billingCycle: cycle,
        pricePaise: newPricePaise,
      },
      paidThrough: sub.planPeriodEnd,
      noExpiry: !sub.planPeriodEnd,
      chargedNowPaise: 0,
      expectedAmountPaise: newPricePaise, // echo this back to confirm
      entitlementChanges: entitlementChanges(
        from?.entitlements,
        to.entitlements,
      ),
      hasCustomLimits: Object.keys(sub.customLimitsOverride ?? {}).length > 0,
      autopay: {
        status: sub.autopayStatus,
        willBeCancelled: willCancelMandate,
      },
    },
  };
}

export const migratePlanService = async (tenantId, input, actor, meta = {}) => {
  const now = new Date();

  if (input.dryRun) {
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_SELECT,
    });
    if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED)
      throw notFound();
    const ctx = await prepareMigration(prisma, tenant, input, now);
    return { dryRun: true, ...ctx.preview };
  }

  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    // Everything is re-read under lock; the preview the admin saw may be stale.
    const ctx = await prepareMigration(tx, tenant, input, now);
    if (input.expectedAmountPaise !== ctx.newPricePaise) {
      throw conflict(
        "PRICE_CHANGED",
        "The price of this plan changed since you previewed it. Preview again before confirming.",
        {
          expectedAmountPaise: input.expectedAmountPaise,
          currentAmountPaise: ctx.newPricePaise,
        },
      );
    }

    // A Razorpay mandate cannot move to another plan, and a surviving one would keep charging
    // the old amount. Queue its cancel in the same transaction as the plan change.
    const stopped = await cancelPlanMandateForAssignment(tx, tenantId);
    await activatePlanAccess(
      tx,
      tenantId,
      {
        planId: ctx.to.id,
        planName: ctx.to.name,
        billingCycle: ctx.cycle,
        periodStart: ctx.sub.planPeriodStart ?? now,
        periodEnd: ctx.sub.planPeriodEnd, // unchanged: the tenant keeps what they paid for
        planSource: ctx.sub.planSource, // a paid tenant is not relabelled as admin-assigned
        moneyReceived: ctx.sub.moneyReceived,
      },
      now,
    );
    return { tenant, ctx, stopped };
  });

  const { tenant, ctx, stopped } = out;
  kick(stopped.postCommit?.kickCancelWorker);
  const mandatesQueued = stopped.cancels.length;
  const fromName = ctx.preview.from.planName;

  await audit(
    actor,
    meta,
    tenant,
    "PLAN_CHANGE_APPLIED",
    `Migrated "${tenant.tenantName}" from "${fromName ?? "no plan"}" to "${ctx.to.name}"`,
    {
      reason: input.reason ?? null,
      fromPlanId: ctx.sub.planId,
      fromPlan: fromName,
      toPlanId: ctx.to.id,
      toPlan: ctx.to.name,
      fromBillingCycle: ctx.sub.billingCycle,
      toBillingCycle: ctx.cycle,
      oldPricePaise: ctx.oldPricePaise,
      newPricePaise: ctx.newPricePaise,
      paidThrough: ctx.sub.planPeriodEnd,
      mandatesQueuedForCancel: mandatesQueued,
      entitlementChanges: ctx.preview.entitlementChanges,
    },
  );

  const paidThrough = ctx.sub.planPeriodEnd
    ? fmtDate(ctx.sub.planPeriodEnd)
    : null;
  const note = [
    paidThrough
      ? `Your paid period is unchanged and runs until ${paidThrough}. You have not been charged for this change.`
      : "You have not been charged for this change.",
    mandatesQueued > 0
      ? "AutoPay on your previous plan has been cancelled. Set up AutoPay again from your billing page if you want automatic renewals on the new plan."
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  await notify(sendStatusUpdateEmail, tenant.email, {
    tenantName: tenant.tenantName,
    ...(fromName ? { oldPlan: fromName } : {}),
    newPlan: ctx.to.name,
    newStatus: "ACTIVE",
    effectiveDate: fmtDate(now),
    note,
  });

  return {
    subscription: await loadSummary(tenantId),
    from: ctx.preview.from,
    to: ctx.preview.to,
    mandatesQueuedForCancel: mandatesQueued,
  };
};

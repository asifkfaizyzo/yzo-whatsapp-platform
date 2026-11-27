## Batch 3: Subscriptions module

Four new files in `backend/src/modules/superadmin/subscriptions/` replace the old ones wholesale, plus two one-word edits in the B4 tenant service. Nothing was patched from the old service, because it cannot run on the new schema.

### Edit to `backend/src/modules/superadmin/tenant/sradmin.tenant.service.js`

The subscriptions list reuses B4's state and "expiring" rules instead of copying them. Export the two helpers.

Find:
```js
const subscriptionStateWhere = (value, now) => {
```
Replace with:
```js
export const subscriptionStateWhere = (value, now) => {
```

Find:
```js
const expiringWhere = (days, now) =>
```
Replace with:
```js
export const expiringWhere = (days, now) =>
```

### 1. `sradmin.subscriptions.schema.js`

```js
// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.schema.js (do not remove this comment)
import { z } from "zod";
import {
  ENTITLEMENT_REGISTRY,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from "../../../lib/entitlements/registry.js";


const idString = z.string().trim().min(1).max(64);
const optionalReason = z.string().trim().max(500).optional();
const requiredReason = z.string().trim().min(3).max(500);
const isoDate = z.iso.datetime({ offset: true });
const notInFuture = (v) => new Date(v).getTime() <= Date.now() + 60_000;


export const BILLING_CYCLES = ["MONTHLY", "QUARTERLY", "ANNUAL"];
export const OFFLINE_PAYMENT_METHODS = [
  "offline_bank_transfer",
  "cash",
  "direct_upi",
  "cheque",
  "imps",
  "neft",
  "rtgs",
];
const PLAN_SOURCES = ["TRIAL", "PURCHASE", "ADMIN_ASSIGNED"];
const cycle = z.enum(BILLING_CYCLES);


// ── Params / query ───────────────────────────────────────────────────────────
export const tenantParamSchema = z.strictObject({ tenantId: idString });
export const tenantAddOnParamSchema = z.strictObject({
  tenantId: idString,
  tenantAddOnId: idString,
});


export const listQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  subscription: z
    .enum(["NONE", "TRIALING", "ACTIVE", "GRACE", "GRACE_PERIOD", "BLOCKED", "EXPIRED"])
    .optional()
    .transform((v) => (v === "GRACE_PERIOD" ? "GRACE" : v)),
  planId: idString.optional(),
  planSource: z.enum(PLAN_SOURCES).optional(),
  search: z.string().trim().max(100).optional(),
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  sortBy: z.enum(["updatedAt", "planPeriodEnd"]).default("updatedAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});


// ── Assign plan (§3.3) ───────────────────────────────────────────────────────
const paymentSchema = z.strictObject({
  method: z.enum(OFFLINE_PAYMENT_METHODS),
  reference: z.string().trim().min(3).max(64),
  // Integer paise, GST included. Omitted = the plan's GST-inclusive price for the cycle.
  amountPaise: z.number().int().min(1).max(1_000_000_000).optional(),
  paidAt: isoDate.refine(notInFuture, "paidAt cannot be in the future").optional(),
});


export const assignPlanSchema = z
  .strictObject({
    planId: idString,
    billingCycle: cycle.default("MONTHLY"),
    periodEnd: isoDate.optional(),
    noExpiry: z.boolean().default(false),
    paymentReceived: z.boolean(),
    payment: paymentSchema.optional(),
    // undefined keeps the tenant's current override, null clears it, 0 = no grace.
    graceDays: z.number().int().min(0).max(365).nullable().optional(),
    reason: optionalReason,
  })
  .superRefine((v, ctx) => {
    const add = (path, message) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.noExpiry && v.periodEnd) add("periodEnd", "Choose an end date or no expiry, not both");
    if (!v.noExpiry && !v.periodEnd) add("periodEnd", "Enter an end date, or choose no expiry");
    if (v.paymentReceived) {
      if (!v.payment) add("payment", "Payment details are required when payment is received");
      if (v.noExpiry) add("noExpiry", "A plan with payment needs an end date");
    } else if (v.payment) {
      add("payment", "Remove the payment details when no payment was received");
    }
  });


// ── Other lifecycle bodies ───────────────────────────────────────────────────
export const extendSchema = z
  .strictObject({
    days: z.number().int().min(1).max(3650).optional(),
    newPeriodEnd: isoDate.optional(),
    reason: optionalReason,
  })
  .superRefine((v, ctx) => {
    const both = v.days != null && v.newPeriodEnd != null;
    const none = v.days == null && v.newPeriodEnd == null;
    if (both || none) {
      ctx.addIssue({
        code: "custom",
        path: ["days"],
        message: "Send exactly one of days or newPeriodEnd",
      });
    }
  });


export const graceSchema = z.strictObject({
  days: z.number().int().min(1).max(365), // lengthen only; enforced by the writer
  reason: optionalReason,
});


export const blockSchema = z.strictObject({ reason: requiredReason });
export const unblockSchema = z.strictObject({ reason: optionalReason });


// ── Overrides ────────────────────────────────────────────────────────────────
const CATALOG_BY_KEY = {
  allowedChannels: CHANNEL_CATALOG,
  allowedIntegrations: INTEGRATION_CATALOG,
};


const valueSchemaFor = (key, meta) => {
  switch (meta.type) {
    case "INT":
      return z.number().int().min(-1).max(2_000_000_000); // -1 = unlimited
    case "BOOLEAN":
      return z.boolean();
    case "STRING_ARRAY": {
      const catalog = CATALOG_BY_KEY[key];
      if (!catalog) {
        throw new Error(`No catalog mapped for STRING_ARRAY entitlement "${key}"`);
      }
      return z
        .array(z.enum(catalog))
        .refine((a) => new Set(a).size === a.length, "duplicate values");
    }
    default:
      throw new Error(`Unsupported entitlement type "${meta.type}" for "${key}"`);
  }
};


const limitsShape = Object.fromEntries(
  Object.entries(ENTITLEMENT_REGISTRY).map(([key, meta]) => [
    key,
    valueSchemaFor(key, meta).optional(),
  ]),
);


export const updateLimitsSchema = z.strictObject({
  limits: z.strictObject(limitsShape), // {} clears every override
  reason: optionalReason,
});


// ── Add-on grants ────────────────────────────────────────────────────────────
export const grantAddOnSchema = z.strictObject({
  addOnId: idString,
  quantity: z.number().int().min(1).max(1000).default(1),
  expiresAt: isoDate.nullable().optional(), // null / omitted = until revoked
  reason: optionalReason,
});


export const revokeAddOnSchema = z.strictObject({ reason: optionalReason });
```

### 2. `sradmin.subscriptions.service.js`

```js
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
import { extractAddOnUnits } from "../../../lib/billingPeriod.js";
import { resolveAllEntitlements } from "../../../lib/entitlements/entitlement.service.js";
import { getUsageSummary, grantCredits } from "../../../lib/entitlements/usage.service.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import {
  sendStatusUpdateEmail,
  sendSubscriptionExtendedEmail,
  sendSubscriptionBlockedEmail,
  sendSubscriptionUnblockedEmail,
} from "../../email/index.js";
import { subscriptionStateWhere, expiringWhere } from "../tenant/sradmin.tenant.service.js";


// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const DAY_MS = 86_400_000;
const addDays = (date, n) => new Date(new Date(date).getTime() + n * DAY_MS);


const fmtDate = (d) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : null;


const notFound = (what = "Tenant") =>
  AuthError.fromCode(ACCESS_CODES.NOT_FOUND, `${what} not found`);
const conflict = (code, message, details = null) => new AuthError(message, 409, code, details);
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
  customTenantId: true,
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
  updatedAt: true,
};
const PLAN_BRIEF = { select: { id: true, name: true, planType: true } };
const SUB_WITH_PLAN = { ...SUB_CORE, plan: PLAN_BRIEF };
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
    logger.warn("[sradmin.subscriptions] email failed", { error: err?.message });
  }
};


const kick = (flag) => {
  if (!flag) return;
  try {
    kickCancelWorker();
  } catch (err) {
    logger.warn("[sradmin.subscriptions] could not kick cancel worker", { error: err?.message });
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
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId }, select: TENANT_SELECT });
  if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED) throw notFound();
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
    noExpiry: s.subscriptionStatus === SUBSCRIPTION.ACTIVE && !sub?.planPeriodEnd,
    graceEndsAt: sub?.graceEndsAt ?? null,
    graceDaysOverride: sub?.gracePeriodDays ?? null,
    cancelRequestedAt: sub?.cancelRequestedAt ?? null,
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
  if (q.subscription) tenantAnd.push(subscriptionStateWhere(q.subscription, now));
  if (q.expiringWithinDays) tenantAnd.push(expiringWhere(q.expiringWithinDays, now));
  if (q.search) {
    const contains = { contains: q.search, mode: "insensitive" };
    tenantAnd.push({
      OR: [{ tenantName: contains }, { email: contains }, { username: contains }],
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
    prisma.tenantSubscription.findUnique({ where: { tenantId }, select: SUB_DETAIL }),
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
  const [entitlements, usage] = await Promise.all([
    resolveAllEntitlements(tenantId).catch((e) => {
      logger.warn("[sradmin.subscriptions] resolveAllEntitlements failed", { error: e?.message });
      return null;
    }),
    getUsageSummary(tenantId).catch((e) => {
      logger.warn("[sradmin.subscriptions] getUsageSummary failed", { error: e?.message });
      return null;
    }),
  ]);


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
    addOns,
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
    throw conflict("ACCOUNT_BLOCKED", "This account is blocked. Unblock it before assigning a plan.");
  }
  if (tenant.onboardingStatus === "PENDING") {
    throw conflict(
      "ACCOUNT_NOT_OPERATIONAL",
      "This tenant has not finished signup, so a plan cannot be assigned yet.",
    );
  }
}


const CYCLE_PRICE_FIELD = {
  MONTHLY: "monthlyPrice",
  QUARTERLY: "quarterlyPrice",
  ANNUAL: "annualPrice",
};


function assertAssignablePlan(plan, tenantId, cycle) {
  if (!plan) throw notFound("Plan");
  if (plan.status === "ARCHIVED") {
    throw conflict("PLAN_NOT_ASSIGNABLE", `Plan "${plan.name}" is archived and cannot be assigned.`);
  }
  if (plan.planType === "CUSTOM" && plan.customTenantId !== tenantId) {
    throw conflict(
      "PLAN_NOT_ASSIGNABLE",
      `Plan "${plan.name}" is a custom plan that belongs to a different tenant.`,
    );
  }
  const price = plan[CYCLE_PRICE_FIELD[cycle]];
  if (cycle !== "MONTHLY" && !(price > 0)) {
    throw invalid(`Plan "${plan.name}" has no ${cycle.toLowerCase()} price. Choose a cycle it offers.`);
  }
}


const cancelIntent = (intentId) =>
  prisma.subscriptionIntent
    .updateMany({ where: { id: intentId, status: "PENDING" }, data: { status: "CANCELLED" } })
    .catch(() => {});


export const assignPlanService = async (tenantId, input, actor, meta = {}) => {
  const now = new Date();
  const periodEnd = input.noExpiry ? null : new Date(input.periodEnd);
  if (periodEnd && periodEnd <= now) throw invalid("The end date must be in the future");
  const cycle = input.billingCycle;


  let kind; // "PAID" | "FREE"
  let tenant;
  let plan;
  let prev;
  let payment = null;
  let invoice = null;
  let mandatesQueued = 0;
  let forgivenDebtDays = 0;


  if (input.paymentReceived) {
    kind = "PAID";


    // Pre-checks give clean errors. fulfillPayment re-checks everything under lock.
    tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: TENANT_SELECT });
    if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED) throw notFound();
    assertAssignableTenant(tenant);


    plan = await prisma.subscriptionPlan.findUnique({
      where: { id: input.planId },
      select: PLAN_SELECT,
    });
    assertAssignablePlan(plan, tenantId, cycle);
    if (input.payment.amountPaise == null && !(plan[CYCLE_PRICE_FIELD[cycle]] > 0)) {
      throw invalid("This plan has no price for the chosen cycle. Enter the amount received.");
    }


    prev = await prisma.tenantSubscription.findUnique({
      where: { tenantId },
      select: { subscriptionStatus: true, currentPlan: true, graceDebtDays: true },
    });


    const ref = input.payment.reference.trim();
    const normalizedRef = ref.replace(/\s+/g, " ").toUpperCase();
    // Tenant-scoped idempotency key (cheque / UTR numbers can repeat across tenants).
    const razorpayPaymentId = `OFFLINE:${tenantId}:${normalizedRef}`;
    const duplicateError = () =>
      conflict("DUPLICATE_PAYMENT_REFERENCE", `Reference "${ref}" was already recorded for this tenant.`);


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
          actorName: actor.name || actor.email || "Admin",
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
        },
      });
    } catch (err) {
      await cancelIntent(intent.id);
      if (err?.code === "P2002" && String(err.meta?.target ?? "").includes("razorpayPaymentId")) {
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


    // The admin chose the end date, so any grace debt is forgiven (same as the old manual activation).
    const cleared = await prisma.tenantSubscription.updateMany({
      where: { tenantId, graceDebtDays: { gt: 0 } },
      data: { graceDebtDays: 0, graceDebtPlanPrice: null },
    });
    forgivenDebtDays = cleared.count > 0 ? (prev?.graceDebtDays ?? 0) : 0;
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
      assertAssignablePlan(p, tenantId, cycle);


      const before = await tx.tenantSubscription.findUnique({
        where: { tenantId },
        select: { subscriptionStatus: true, currentPlan: true, graceDebtDays: true },
      });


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
      periodEnd,
      noExpiry: input.noExpiry,
      paymentReceived: input.paymentReceived,
      paymentMethod: input.payment?.method ?? null,
      paymentReference: input.payment?.reference ?? null,
      amountPaise: payment?.totalAmount ?? null,
      paymentId: payment?.id ?? null,
      invoiceNumber: invoice?.invoiceNumber ?? null,
      graceDays: input.graceDays === undefined ? "unchanged" : input.graceDays,
      previousStatus: prev?.subscriptionStatus ?? SUBSCRIPTION.NONE,
      previousPlan: prev?.currentPlan ?? null,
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
      ? { id: payment.id, totalAmount: payment.totalAmount, status: payment.status }
      : null,
    invoice: invoice ? { id: invoice.id, invoiceNumber: invoice.invoiceNumber } : null,
    replacedSubscriptionBlock: replacedBlock,
    mandatesQueuedForCancel: mandatesQueued,
    forgivenGraceDebtDays: forgivenDebtDays,
  };
};


// ─────────────────────────────────────────────────────────────────────────────
// Extend paid period
// ─────────────────────────────────────────────────────────────────────────────
export const extendSubscriptionService = async (tenantId, input, actor, meta = {}) => {
  const now = new Date();


  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);


    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { subscriptionStatus: true, planPeriodEnd: true, currentPlan: true },
    });
    if (!cur) throw conflict("NO_SUBSCRIPTION", "This tenant has no subscription to extend.");


    let newEnd;
    if (input.days != null) {
      // Count from the later of the current end and now, so the tenant gets N full days.
      const base = cur.planPeriodEnd && cur.planPeriodEnd > now ? cur.planPeriodEnd : now;
      newEnd = addDays(base, input.days);
    } else {
      newEnd = new Date(input.newPeriodEnd);
    }


    const res = await extendPeriod(tx, tenantId, { newPeriodEnd: newEnd }, now);
    return { tenant, cur, res, newEnd };
  });


  const { tenant, cur, res, newEnd } = out;
  const daysAdded =
    input.days ?? Math.max(1, Math.ceil((newEnd.getTime() - cur.planPeriodEnd.getTime()) / DAY_MS));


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
export const setGraceService = async (tenantId, { days, reason }, actor, meta = {}) => {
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
export const blockSubscriptionService = async (tenantId, { reason }, actor, meta = {}) => {
  const now = new Date();


  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);
    const res = await cascadeSubscriptionBlock(tx, tenantId, { reason, actorId: actor.id }, now);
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


export const unblockSubscriptionService = async (tenantId, { reason } = {}, actor, meta = {}) => {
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
export const updateLimitsService = async (tenantId, { limits, reason }, actor, meta = {}) => {
  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);


    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: { customLimitsOverride: true },
    });
    if (!cur) {
      throw conflict("NO_SUBSCRIPTION", "This tenant has no subscription to override limits on.");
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
  if (expires && expires <= now) throw invalid("expiresAt must be in the future");


  const out = await runInTx(async (tx) => {
    const tenant = await loadTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);


    // Design §8.4: a grant needs an ACTIVE or TRIALING subscription.
    const cur = await tx.tenantSubscription.findUnique({
      where: { tenantId },
      select: {
        subscriptionStatus: true,
        planSource: true,
        planPeriodEnd: true,
        graceEndsAt: true,
      },
    });
    const eff = effectiveSubscription(cur ?? { subscriptionStatus: SUBSCRIPTION.NONE }, now);
    const grantable =
      cur &&
      [SUBSCRIPTION.ACTIVE, SUBSCRIPTION.TRIALING].includes(cur.subscriptionStatus) &&
      eff.state !== SUBSCRIPTION.EXPIRED;
    if (!grantable) {
      throw conflict(
        "SUBSCRIPTION_NOT_ACTIVE",
        "Add-ons can only be granted while the subscription is active or trialing. Assign a plan first.",
        { status: eff.state },
      );
    }


    const addOn = await tx.planAddOn.findUnique({ where: { id: addOnId } });
    if (!addOn) throw notFound("Add-on");
    if (!addOn.isActive) throw conflict("ADDON_INACTIVE", `Add-on "${addOn.name}" is inactive.`);


    // One-time top-up: credits go straight into the perpetual pool (no TenantAddOn row).
    if (addOn.type === "ONE_TIME_TOPUP") {
      if (expires) throw invalid("Top-up credits never expire. Remove expiresAt.");
      const problem = topUpProblem(addOn, quantity);
      if (problem) {
        throw conflict("ADDON_MISCONFIGURED", `Top-up "${addOn.name}" cannot be granted: ${problem}`);
      }
      const amount = extractAddOnUnits(addOn) * quantity;
      const credits = await grantCredits(tenantId, addOn.entitlementKey, amount, tx);
      return { kind: "TOPUP", tenant, addOn, amount, credits };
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
    return { kind: "RECURRING", tenant, addOn, row };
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
    },
  );


  const addOnInfo = { id: addOn.id, name: addOn.name, key: addOn.key };
  return kind === "TOPUP"
    ? { kind, addOn: addOnInfo, credits: out.credits }
    : { kind, tenantAddOn: out.row, addOn: addOnInfo };
};


export const revokeAddOnService = async (tenantId, tenantAddOnId, { reason }, actor, meta = {}) => {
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
      throw conflict("ADDON_NOT_ACTIVE", `This add-on is already ${found.status.toLowerCase()}.`);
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
```

### 3. `sradmin.subscriptions.controller.js`

I did not import `parseOrThrow` from `http.error.js`, because I haven't seen its text this session. The six-line helper below uses only `HttpError`, whose signature is verified. Error handling matches B4: `AuthError` and `HttpError` both carry `statusCode`, and 5xx responses are hidden.

```js
// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.controller.js (do not remove this comment)
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import { extractRequestMeta } from "../../../lib/utils/request.meta.js";
import {
  tenantParamSchema,
  tenantAddOnParamSchema,
  listQuerySchema,
  assignPlanSchema,
  extendSchema,
  graceSchema,
  blockSchema,
  unblockSchema,
  updateLimitsSchema,
  grantAddOnSchema,
  revokeAddOnSchema,
} from "./sradmin.subscriptions.schema.js";
import {
  listSubscriptionsService,
  getSubscriptionDetailService,
  assignPlanService,
  extendSubscriptionService,
  setGraceService,
  blockSubscriptionService,
  unblockSubscriptionService,
  updateLimitsService,
  grantAddOnService,
  revokeAddOnService,
} from "./sradmin.subscriptions.service.js";


const actorOf = (req) => ({
  id: req.srAdmin?.id,
  name: req.srAdmin?.name ?? req.srAdmin?.email ?? null,
  email: req.srAdmin?.email ?? null,
});


const ok = (res, message, data) => res.status(200).json({ success: true, message, data });


function parse(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new HttpError(
    400,
    "Validation failed",
    result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
  );
}


// AuthError and HttpError both carry statusCode. Anything else is a bug: log it, hide it.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error("[sradmin.subscriptions] unexpected error", { error: err?.message, stack: err?.stack });
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};


export const listSubscriptions = handle(async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  return ok(res, "Subscriptions fetched", await listSubscriptionsService(q));
});


export const getSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  return ok(res, "Subscription fetched", await getSubscriptionDetailService(tenantId));
});


export const assignPlan = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(assignPlanSchema, req.body);
  const data = await assignPlanService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Plan assigned", data);
});


export const extendSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(extendSchema, req.body);
  const data = await extendSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Paid period extended", data);
});


export const updateGrace = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(graceSchema, req.body);
  const data = await setGraceService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Grace period updated", data);
});


export const blockSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(blockSchema, req.body);
  const data = await blockSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Subscription blocked", data);
});


export const unblockSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(unblockSchema, req.body ?? {});
  const data = await unblockSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Subscription unblocked", data);
});


export const updateLimits = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(updateLimitsSchema, req.body);
  const data = await updateLimitsService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, data.changed ? "Limits updated" : "No changes", data);
});


export const grantAddOn = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(grantAddOnSchema, req.body);
  const data = await grantAddOnService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Add-on granted", data);
});


export const revokeAddOn = handle(async (req, res) => {
  const { tenantId, tenantAddOnId } = parse(tenantAddOnParamSchema, req.params);
  const body = parse(revokeAddOnSchema, req.body ?? {});
  const data = await revokeAddOnService(tenantId, tenantAddOnId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Add-on revoked", data);
});
```

### 4. `sradmin.subscriptions.routes.js`

```js
// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireSRAdmin } from "../../../middleware/requireSRAdmin.js";
import {
  listSubscriptions,
  getSubscription,
  assignPlan,
  extendSubscription,
  updateGrace,
  blockSubscription,
  unblockSubscription,
  updateLimits,
  grantAddOn,
  revokeAddOn,
} from "./sradmin.subscriptions.controller.js";


const router = Router();


router.use(authenticate, requireSRAdmin);


router.get("/", listSubscriptions);
router.get("/:tenantId", getSubscription);


router.post("/:tenantId/assign-plan", assignPlan);
router.post("/:tenantId/extend", extendSubscription);
router.put("/:tenantId/grace", updateGrace);
router.post("/:tenantId/block", blockSubscription);
router.post("/:tenantId/unblock", unblockSubscription);
router.put("/:tenantId/limits", updateLimits);


router.post("/:tenantId/addons/grant", grantAddOn);
router.post("/:tenantId/addons/:tenantAddOnId/revoke", revokeAddOn);


export default router;
```

### Verify and lookups

Run from `backend/`, with the dev server stopped:

```powershell
node -e "Promise.all([import('./src/modules/superadmin/subscriptions/sradmin.subscriptions.schema.js'), import('./src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js'), import('./src/modules/superadmin/subscriptions/sradmin.subscriptions.routes.js')]).then(([s, v, r]) => console.log(typeof s.assignPlanSchema, typeof v.assignPlanService, typeof r.default)).catch(e => { console.error(e.message); process.exit(1) })"
```
Expected: `object function function`. If it says `does not provide an export named …`, paste the line.

Then run these three lookups:

```powershell
Select-String -Path src\app.js -Pattern "sradmin" | ForEach-Object { "$($_.Path.Replace((Get-Location).Path + '\','')):$($_.LineNumber): $($_.Line.Trim())" }
```
```powershell
Select-String -Path prisma\schema\billing.prisma -Pattern "offlineMethod|offlineReference" | ForEach-Object { "$($_.Path.Replace((Get-Location).Path + '\','')):$($_.LineNumber): $($_.Line.Trim())" }
```
```powershell
Select-String -Path src\modules\email\templates\subscriptionBlocked.js,src\modules\email\templates\subscriptionUnblocked.js,src\modules\email\templates\subscriptionExtended.js -Pattern "paidThrough|newPeriodEnd" | ForEach-Object { "$($_.Path.Replace((Get-Location).Path + '\','')):$($_.LineNumber): $($_.Line.Trim())" }
```
- **First lookup:** I wrote the routes file with `export default router`. This shows how `app.js` imports it, and it also covers the plans and add-ons mounts for Batches 4 and 5. If it uses a named import, I'll adjust the last line.
- **Second lookup:** I need to know whether `Payment.offlineMethod` is a plain string or an enum. I kept your seven old method values (`offline_bank_transfer`, `cash`, and so on) and pass them through unchanged. If it's an enum, I'll change that one constant.
- **Third lookup:** the emails get dates as preformatted strings like `05 Mar 2025`, the same way the old service did. The lookup shows whether the Batch 1 templates expect that.

### Decisions in this batch

- **Revoke add-on:** I kept the old rule, so only `ADMIN_GRANT` rows can be revoked. Design §8.4 says "any active add-on", but revoking a purchased one means cancelling its mandate and deciding on a refund. Tell me if you want purchased add-ons revocable too.
- **Grace debt:** an admin assign forgives any grace debt, because the admin picks the end date. This matches the old manual activation and is recorded in the audit entry.
- **Limits override:** it needs an existing subscription row and no longer creates one.
- **List query:** the status filter is now `subscription=` and takes `NONE`, `TRIALING`, `ACTIVE`, `GRACE`, `BLOCKED` or `EXPIRED`. Deleted tenants are always excluded.
- **Money:** all amounts in responses and in `payment.amountPaise` are integer paise.
- **Errors:** validation returns 400. Domain refusals return 409 or 422 with a `code`, such as `ACCOUNT_BLOCKED`, `PLAN_NOT_ASSIGNABLE`, `DUPLICATE_PAYMENT_REFERENCE`, `PAYMENT_RECORDED_NOT_APPLIED` and `SUBSCRIPTION_NOT_ACTIVE`.
- **Audit:** I used `logAdminAction` because its call shape is fully known from the old service. `auditEvent` needs an actor `type` for super-admins that I haven't seen.

Batch 4 (plans) needs these four files, in `backend/src/modules/superadmin/plans/`: `sradmin.plans.service.js`, `sradmin.plans.schema.js`, `sradmin.plans.routes.js`, `sradmin.plans.controller.js`.
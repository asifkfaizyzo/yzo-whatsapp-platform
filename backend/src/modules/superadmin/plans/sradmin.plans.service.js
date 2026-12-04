// backend/src/modules/superadmin/plans/sradmin.plans.service.js (do not remove this comment)

import prisma from "../../../config/prisma.js";
import {
  ENTITLEMENT_REGISTRY,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
  getDefaultEntitlements,
} from "../../../lib/entitlements/registry.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  PLAN_TYPES,
  PLAN_VISIBILITIES,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
  ENTITLEMENT_CATALOGS,
} from "./sradmin.plans.schema.js";



const PLAN_INCLUDE = {
  _count: { select: { tenantSubscriptions: true } },
  allowedAddOns: {
    select: {
      id: true,
      key: true,
      name: true,
      type: true,
      billingCycle: true,
      price: true,
      isActive: true,
      entitlementKey: true,
      entitlementValue: true,
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  },
};


// Mandate states that still reference the plan's Razorpay plan.
const LIVE_MANDATE_STATES = ["PENDING", "ENABLED", "PAUSED"];


// [price field, its Razorpay plan-id field, cycle label]
const PRICE_FIELDS = [
  ["monthlyPrice", "razorpayMonthlyPlanId", "MONTHLY"],
  ["quarterlyPrice", "razorpayQuarterlyPlanId", "QUARTERLY"],
  ["annualPrice", "razorpayAnnualPlanId", "ANNUAL"],
];



// ─────────────────────────── helpers ───────────────────────────



/**
 * Domain refusal: HttpError (status + message + optional details) carrying a
 * machine-readable `code`. The controller returns `code` in the response body.
 */
function refuse(status, code, message, details = null) {
  const err = new HttpError(status, message, details);
  err.code = code;
  return err;
}



function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}



function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}



/**
 * What subscribers would actually resolve from a stored entitlements object:
 * registry defaults under the stored values, arrays sorted. Two stored objects that
 * resolve identically are NOT a change (key order, omitted-vs-default, array order).
 */
function resolvedEntitlements(value) {
  const stored = isPlainObject(value) ? value : {};
  const merged = { ...getDefaultEntitlements(), ...stored };
  const out = {};
  for (const key of Object.keys(merged).sort()) {
    const v = merged[key];
    out[key] = Array.isArray(v) ? [...v].sort() : v;
  }
  return out;
}



const entitlementsDiffer = (a, b) =>
  stableStringify(resolvedEntitlements(a)) !== stableStringify(resolvedEntitlements(b));



function rethrowPrisma(error) {
  if (error?.code === "P2002") {
    throw refuse(409, "PLAN_NAME_TAKEN", "A plan with this name already exists");
  }
  throw error;
}



/**
 * A subscription that is effectively operational on this plan right now:
 * TRIALING before its end, or ACTIVE (inside the period, inside grace, or with no expiry).
 * Drives the archive guard.
 */
function liveSubscriptionWhere(now) {
  return {
    OR: [
      { subscriptionStatus: "TRIALING", planPeriodEnd: { gte: now } },
      {
        subscriptionStatus: "ACTIVE",
        OR: [
          { planPeriodEnd: null },
          { planPeriodEnd: { gte: now } },
          { graceEndsAt: { gte: now } },
        ],
      },
    ],
  };
}



/**
 * A BLOCKED subscription still inside its paid period. It keeps resolving this plan's
 * entitlements and becomes ACTIVE on unblock, so it counts for the edit lock, but not
 * for the archive guard.
 */
function blockedInPeriodWhere(now) {
  return { subscriptionStatus: "BLOCKED", planPeriodEnd: { gte: now } };
}



/**
 * Everything that references a plan, in one place. Drives the edit lock,
 * the archive guard and the delete rule.
 */
async function getPlanUsage(planId, db = prisma, now = new Date()) {
  const [
    liveSubscriptions,
    blockedInPeriod,
    activeMandates,
    pendingCheckouts,
    subscriptionsEver,
    paymentsEver,
    intentsEver,
  ] = await Promise.all([
    db.tenantSubscription.count({ where: { planId, ...liveSubscriptionWhere(now) } }),
    db.tenantSubscription.count({ where: { planId, ...blockedInPeriodWhere(now) } }),
    db.tenantSubscription.count({
      where: { planId, autopayStatus: { in: LIVE_MANDATE_STATES } },
    }),
    db.subscriptionIntent.count({
      where: { planId, status: "PENDING", expiresAt: { gt: now } },
    }),
    db.tenantSubscription.count({ where: { planId } }),
    db.payment.count({ where: { planId } }),
    db.subscriptionIntent.count({ where: { planId } }),
  ]);



  return {
    liveSubscriptions,
    blockedInPeriod,
    activeMandates,
    pendingCheckouts,
    subscriptionsEver,
    paymentsEver,
    intentsEver,
    editLocked: liveSubscriptions + blockedInPeriod + activeMandates + pendingCheckouts > 0,
    hasHistory: subscriptionsEver + paymentsEver + intentsEver > 0,
  };
}



// Scalar fields recorded in the audit trail on update.
const AUDITED_PLAN_FIELDS = [
  "name",
  "description",
  "planType",
  "isPromo",
  "visibility",
  "sortOrder",
  "badgeText",
  "monthlyPrice",
  "quarterlyPrice",
  "annualPrice",
  "originalPrice",
  "offerValidUntil",
  "hasTrial",
  "trialDays",
];



// Date-safe normalisation (isPlainObject() treats Date as an object, so it can't be compared directly)
const comparable = (v) => (v instanceof Date ? v.toISOString() : v ?? null);



function buildPlanChangeSet(before, after) {
  const changes = {};



  for (const field of AUDITED_PLAN_FIELDS) {
    const from = comparable(before[field]);
    const to = comparable(after[field]);
    if (stableStringify(from) !== stableStringify(to)) {
      changes[field] = { from, to };
    }
  }



  const beforeEnt = isPlainObject(before.entitlements) ? before.entitlements : {};
  const afterEnt = isPlainObject(after.entitlements) ? after.entitlements : {};
  const entitlementChanges = {};
  for (const key of new Set([...Object.keys(beforeEnt), ...Object.keys(afterEnt)])) {
    const from = beforeEnt[key] ?? null;
    const to = afterEnt[key] ?? null;
    if (stableStringify(from) !== stableStringify(to)) {
      entitlementChanges[key] = { from, to };
    }
  }
  if (Object.keys(entitlementChanges).length) changes.entitlements = entitlementChanges;

  const beforeAddOns = (before.allowedAddOns || []).map((a) => a.id).sort();
  const afterAddOns = (after.allowedAddOns || []).map((a) => a.id).sort();
  if (stableStringify(beforeAddOns) !== stableStringify(afterAddOns)) {
    changes.allowedAddOnIds = { from: beforeAddOns, to: afterAddOns };
  }

  return changes;
}



function serializePlan(plan, activeSubscribers = 0, usage = null) {
  // trialRequiresCard is no longer part of the admin API (every trial is cardless) [D33].
  const { _count, trialRequiresCard, allowedAddOns, ...rest } = plan;
  const stored = isPlainObject(plan.entitlements) ? plan.entitlements : {};
  const out = {
    ...rest,
    allowedAddOns: allowedAddOns ?? [],
    statusLabel: PLAN_STATUS_LABELS[plan.status] ?? plan.status,
    // What the engine will actually resolve for this plan (stored values over registry defaults)
    resolvedEntitlements: { ...getDefaultEntitlements(), ...stored },
    isOfferExpired: Boolean(plan.offerValidUntil && plan.offerValidUntil <= new Date()),
    totalSubscribers: _count?.tenantSubscriptions ?? 0,
    activeSubscribers,
  };



  if (usage) {
    out.locks = {
      editLocked: usage.editLocked, // price and entitlements are frozen
      liveSubscriptions: usage.liveSubscriptions,
      blockedInPeriod: usage.blockedInPeriod,
      activeMandates: usage.activeMandates,
      pendingCheckouts: usage.pendingCheckouts,
      // Archive needs the plan deprecated first, and nobody trialing/active on it.
      canArchive: plan.status === "INACTIVE" && usage.liveSubscriptions === 0,
      canDelete: !usage.hasHistory,
    };
  }
  return out;
}



async function findPlanOrThrow(id, db = prisma) {
  const plan = await db.subscriptionPlan.findUnique({
    where: { id },
    include: PLAN_INCLUDE,
  });
  if (!plan) throw refuse(404, "PLAN_NOT_FOUND", "Plan not found");
  return plan;
}



function assertNotArchived(plan, what) {
  if (plan.status === "ARCHIVED") {
    throw refuse(409, "PLAN_ARCHIVED", `Archived plans cannot be ${what}`);
  }
}



/**
 * Cross-field business rules. Runs against the FINAL (merged) plan state.
 * All prices are integer paise.
 */
function assertPlanRules(p) {
  if (p.planType === "CUSTOM") {
    if (p.visibility !== "HIDDEN") {
      throw new HttpError(400, "CUSTOM plans must have visibility HIDDEN");
    }
    if (p.isPromo) {
      throw new HttpError(400, "CUSTOM plans cannot be marked as promotional (isPromo must be false)");
    }
    if (p.hasTrial) {
      throw new HttpError(400, "CUSTOM plans cannot offer a trial (they are admin-assigned)");
    }
  } else {
    if (!(p.monthlyPrice > 0)) {
      throw new HttpError(400, "monthlyPrice must be greater than 0 for REGULAR plans");
    }
    if (p.quarterlyPrice != null && !(p.quarterlyPrice > 0)) {
      throw new HttpError(400, "quarterlyPrice must be greater than 0 when set");
    }
    if (p.annualPrice != null && !(p.annualPrice > 0)) {
      throw new HttpError(400, "annualPrice must be greater than 0 when set");
    }
  }

  if (p.originalPrice != null && !(p.originalPrice > p.monthlyPrice)) {
    throw new HttpError(
      400,
      "originalPrice (strikethrough) must be greater than monthlyPrice"
    );
  }
}



function assertOfferInFuture(offerValidUntil) {
  if (offerValidUntil && offerValidUntil <= new Date()) {
    throw new HttpError(400, "offerValidUntil must be a future date/time");
  }
}



// ─────────────────────────── services ───────────────────────────



export const getRegistryMetadataService = () => {
  const entitlements = Object.entries(ENTITLEMENT_REGISTRY).map(([key, meta]) => {
    // counterModel is an internal implementation detail — not exposed to forms
    const { counterModel, ...publicMeta } = meta;
    return { key, ...publicMeta, catalog: ENTITLEMENT_CATALOGS[key] ?? null };
  });



  return {
    unlimitedValue: -1,
    categories: [...new Set(entitlements.map((e) => e.category))],
    entitlements,
    catalogs: {
      integrations: [...INTEGRATION_CATALOG],
      channels: [...CHANNEL_CATALOG],
    },
    enums: {
      planTypes: PLAN_TYPES,
      visibilities: PLAN_VISIBILITIES,
      statuses: PLAN_STATUSES,
      statusLabels: PLAN_STATUS_LABELS, // INACTIVE is shown as "Deprecated"
    },
  };
};



export const listPlansService = async (filters = {}) => {
  const where = {};
  if (filters.status) where.status = filters.status;
  else if (!filters.includeArchived) where.status = { not: "ARCHIVED" };
  if (filters.planType) where.planType = filters.planType;
  if (filters.visibility) where.visibility = filters.visibility;
  if (filters.isPromo !== undefined) where.isPromo = filters.isPromo;
  if (filters.search) where.name = { contains: filters.search, mode: "insensitive" };



  const plans = await prisma.subscriptionPlan.findMany({
    where,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: PLAN_INCLUDE,
  });



  const now = new Date();
  const grouped = plans.length
    ? await prisma.tenantSubscription.groupBy({
        by: ["planId"],
        where: { planId: { in: plans.map((p) => p.id) }, ...liveSubscriptionWhere(now) },
        _count: { _all: true },
      })
    : [];



  const liveByPlan = new Map(grouped.map((g) => [g.planId, g._count._all]));



  return plans.map((plan) => serializePlan(plan, liveByPlan.get(plan.id) ?? 0));
};



export const getPlanByIdService = async (id) => {
  const plan = await prisma.subscriptionPlan.findUnique({
    where: { id },
    include: PLAN_INCLUDE,
  });
  if (!plan) throw refuse(404, "PLAN_NOT_FOUND", "Plan not found");



  const usage = await getPlanUsage(id);
  return serializePlan(plan, usage.liveSubscriptions, usage);
};



export const createPlanService = async (input) => {
  const planType = input.planType ?? "REGULAR";




  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const agg = await prisma.subscriptionPlan.aggregate({ _max: { sortOrder: true } });
    sortOrder = (agg._max.sortOrder ?? -1) + 1; // append at the end
  }




  const data = {
    name: input.name,
    description: input.description ?? null,
    planType,
    isPromo: planType === "CUSTOM" ? false : Boolean(input.isPromo),
    visibility: input.visibility ?? (planType === "CUSTOM" ? "HIDDEN" : "PUBLIC"),
    sortOrder,
    badgeText: input.badgeText ?? null,
    monthlyPrice: input.monthlyPrice,
    quarterlyPrice: input.quarterlyPrice ?? null,
    annualPrice: input.annualPrice ?? null,
    originalPrice: input.originalPrice ?? null,
    offerValidUntil: input.offerValidUntil ?? null,
    hasTrial: input.hasTrial ?? false,
    entitlements: input.entitlements ?? {},
  };
  if (input.trialDays !== undefined) data.trialDays = input.trialDays; // else DB default




  assertPlanRules(data);
  assertOfferInFuture(data.offerValidUntil);

  if (input.allowedAddOnIds?.length) {
    const count = await prisma.planAddOn.count({
      where: { id: { in: input.allowedAddOnIds } },
    });
    if (count !== input.allowedAddOnIds.length) {
      throw refuse(404, "ADDON_NOT_FOUND", "One or more add-on IDs do not exist");
    }
    data.allowedAddOns = {
      connect: input.allowedAddOnIds.map((id) => ({ id })),
    };
  }

  try {
    const plan = await prisma.subscriptionPlan.create({ data, include: PLAN_INCLUDE });
    return serializePlan(plan, 0);
  } catch (error) {
    return rethrowPrisma(error);
  }
};



export const updatePlanService = async (id, input) => {
  const existing = await findPlanOrThrow(id);
  assertNotArchived(existing, "edited");



  assertPlanRules({ ...existing, ...input });
  if (input.offerValidUntil !== undefined) assertOfferInFuture(input.offerValidUntil);



  const data = { ...input };
  delete data.allowedAddOnIds;

  if (input.allowedAddOnIds !== undefined) {
    if (input.allowedAddOnIds.length > 0) {
      const count = await prisma.planAddOn.count({
        where: { id: { in: input.allowedAddOnIds } },
      });
      if (count !== input.allowedAddOnIds.length) {
        throw refuse(404, "ADDON_NOT_FOUND", "One or more add-on IDs do not exist");
      }
    }
    data.allowedAddOns = {
      set: input.allowedAddOnIds.map((id) => ({ id })),
    };
  }

  // Edit lock: an EXISTING cycle price, or the entitlements, may change only while nothing
  // depends on the plan. Adding a price for a cycle that had none is always allowed.
  // To change either for people already on the plan, create a new plan and migrate them.
  const changedPrices = PRICE_FIELDS.filter(
    ([field]) => input[field] !== undefined && input[field] !== existing[field]
  );
  const lockedFields = changedPrices
    .filter(([field]) => existing[field] != null)
    .map(([field]) => field);



  const entitlementsChanged =
    input.entitlements !== undefined &&
    entitlementsDiffer(input.entitlements, existing.entitlements);
  if (entitlementsChanged) lockedFields.push("entitlements");



  // A Razorpay plan is immutable. Once the lock check passes, nothing references the old
  // one, so drop it for each changed cycle; it is re-created at the next checkout.
  const razorpayPlanIdsReset = [];
  for (const [, rzpField, cycle] of changedPrices) {
    if (existing[rzpField]) {
      data[rzpField] = null;
      razorpayPlanIdsReset.push(cycle);
    }
  }



  const needsLockCheck = lockedFields.length > 0 || razorpayPlanIdsReset.length > 0;



  try {
    const updated = await prisma.$transaction(async (tx) => {
      if (needsLockCheck) {
        const usage = await getPlanUsage(id, tx);
        if (usage.editLocked) {
          throw refuse(
            409,
            "PLAN_EDIT_LOCKED",
            "This plan's price and entitlements are locked while subscribers, mandates or checkouts depend on it. Create a new plan, deprecate this one, and migrate subscribers individually.",
            {
              lockedFields,
              liveSubscriptions: usage.liveSubscriptions,
              blockedInPeriod: usage.blockedInPeriod,
              activeMandates: usage.activeMandates,
              pendingCheckouts: usage.pendingCheckouts,
            }
          );
        }
      }



      // PL7: a rename does NOT rewrite subscription snapshots.
      return tx.subscriptionPlan.update({ where: { id }, data, include: PLAN_INCLUDE });
    });



    const usage = await getPlanUsage(id);



    return {
      plan: serializePlan(updated, usage.liveSubscriptions, usage),
      impact: {
        activeSubscribers: usage.liveSubscriptions,
        entitlementsChanged,
        razorpayPlanIdsReset,
      },
      changes: buildPlanChangeSet(existing, updated), // consumed by the controller for the audit log
    };
  } catch (error) {
    return rethrowPrisma(error);
  }
};



/**
 * Deprecate / reactivate: ACTIVE <-> INACTIVE only (INACTIVE is shown as "Deprecated").
 * Deprecating hides the plan from NEW buyers and assignments. It never touches existing
 * subscribers, their AutoPay, or their ability to renew. ARCHIVED is irreversible.
 */
export const togglePlanStatusService = async (id) => {
  const existing = await findPlanOrThrow(id);
  assertNotArchived(existing, "reactivated or deprecated");



  const nextStatus = existing.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";



  const updated = await prisma.subscriptionPlan.update({
    where: { id },
    data: { status: nextStatus },
    include: PLAN_INCLUDE,
  });



  const usage = await getPlanUsage(id);
  return {
    plan: serializePlan(updated, usage.liveSubscriptions, usage),
    previousStatus: existing.status,
  };
};



/**
 * Archive (irreversible). The plan must be deprecated (INACTIVE) first, and no
 * subscription on it may be TRIALING or ACTIVE (including grace and no-expiry).
 * BLOCKED and EXPIRED subscribers are unaffected, and Razorpay plan IDs are left untouched.
 */
export const archivePlanService = async (id, { actorId = null } = {}) => {
  const now = new Date();



  return prisma.$transaction(async (tx) => {
    const existing = await findPlanOrThrow(id, tx);
    if (existing.status === "ARCHIVED") {
      throw refuse(409, "PLAN_ALREADY_ARCHIVED", "Plan is already archived");
    }
    if (existing.status !== "INACTIVE") {
      throw refuse(
        409,
        "PLAN_NOT_DEPRECATED",
        "Deprecate this plan before archiving it."
      );
    }



    const usage = await getPlanUsage(id, tx, now);
    if (usage.liveSubscriptions > 0) {
      throw refuse(
        409,
        "PLAN_HAS_LIVE_SUBSCRIBERS",
        `Cannot archive: ${usage.liveSubscriptions} subscription(s) on this plan are still on trial, active or in grace. Migrate them to another plan, or wait for them to end.`,
        { liveSubscriptions: usage.liveSubscriptions }
      );
    }



    const plan = await tx.subscriptionPlan.update({
      where: { id },
      data: { status: "ARCHIVED", archivedAt: now, archivedBy: actorId },
      include: PLAN_INCLUDE,
    });



    return { plan: serializePlan(plan, 0), previousStatus: existing.status };
  });
};



/**
 * orderedIds must be the COMPLETE list of non-archived plans in desired order.
 * sortOrder = index. A stale list (plans added/removed meanwhile) is rejected.
 */
export const reorderPlansService = async (orderedIds) => {
  const live = { status: { not: "ARCHIVED" } };
  const total = await prisma.subscriptionPlan.count({ where: live });
  const found = await prisma.subscriptionPlan.count({
    where: { id: { in: orderedIds }, ...live },
  });



  if (found !== orderedIds.length) {
    throw refuse(404, "PLAN_NOT_FOUND", "One or more plan IDs do not exist or are archived");
  }
  if (orderedIds.length !== total) {
    throw refuse(
      409,
      "PLAN_LIST_STALE",
      "orderedIds must contain every non-archived plan. The plan list has changed — refresh and retry."
    );
  }



  await prisma.$transaction(
    orderedIds.map((planId, index) =>
      prisma.subscriptionPlan.update({ where: { id: planId }, data: { sortOrder: index } })
    )
  );



  return listPlansService({});
};



/**
 * A real delete is allowed only if nothing ever referenced the plan
 * (no subscription row, payment or checkout intent). Otherwise deprecate, then archive it.
 */
export const deletePlanService = async (id) => {
  return prisma.$transaction(async (tx) => {
    const existing = await findPlanOrThrow(id, tx);



    const usage = await getPlanUsage(id, tx);
    if (usage.hasHistory) {
      throw refuse(
        409,
        "PLAN_HAS_HISTORY",
        "Cannot delete: this plan has been used (subscriptions, payments or checkouts). Deprecate and archive it instead.",
        {
          subscriptions: usage.subscriptionsEver,
          payments: usage.paymentsEver,
          checkouts: usage.intentsEver,
        }
      );
    }



    await tx.subscriptionPlan.delete({ where: { id } });



    return { id: existing.id, name: existing.name };
  });
};



/**
 * Called when a tenant is DELETED.
 * CUSTOM plans are now reusable templates, not bound to a specific tenant ID,
 * so they are never deleted or archived on tenant deletion.
 */
export async function archiveCustomPlansForTenant() {
  return [];
}
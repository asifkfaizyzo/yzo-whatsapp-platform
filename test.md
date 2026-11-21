Here are the exact **FIND** and **REPLACE** blocks for `backend/src/modules/tenant/plans/tenant.plans.service.js` and `backend/src/modules/tenant/addons/tenant.addons.service.js`.

---

### 1. `backend/src/modules/tenant/plans/tenant.plans.service.js`

#### Block 1 of 4 — Registry Import, Entitlement Merger & Catalog/Subscription Formatters

**FIND:**
```javascript
import { ENTITLEMENT_ARRAY } from "../../../lib/entitlements/registry.js";
```

**REPLACE WITH:**
```javascript
import {
  ENTITLEMENT_ARRAY,
  ENTITLEMENT_MAP,
} from "../../../lib/entitlements/registry.js";
```

---

#### Block 2 of 4 — `buildPlanEntitlements`, Catalog Formatters, Public & Tenant Plan Queries, Trial & Schedule Services

**FIND:**
```javascript
/**
 * Merges a plan's stored features JSON with ENTITLEMENT_ARRAY defaults so every
 * entitlement key is guaranteed present.
 */
function buildPlanEntitlements(featuresJson) {
  const raw =
    featuresJson &&
    typeof featuresJson === "object" &&
    !Array.isArray(featuresJson)
      ? featuresJson
      : {};

  const mergedFeatures = {};
  const structured = [];

  for (const def of ENTITLEMENT_ARRAY) {
    const val = raw[def.key] !== undefined ? raw[def.key] : def.defaultValue;
    mergedFeatures[def.key] = val;
    structured.push({
      key: def.key,
      label: def.label,
      category: def.category,
      type: def.type,
      unit: def.unit || null,
      value: val,
    });
  }

  return { mergedFeatures, structured };
}

/**
 * Formats a SubscriptionPlan row for public or tenant catalog consumption.
 */
function formatPlanForCatalog(
  plan,
  gstRef,
  { isCurrentPlan = false, isCustomForTenant = false, now = new Date() } = {},
) {
  const { mergedFeatures, structured } = buildPlanEntitlements(plan.features);
  const offerExpired = isPlanOfferExpired(plan, now);

  const monthlyPricing = computePriceBreakdown(
    plan.monthlyPrice,
    gstRef,
    1,
    plan.originalMonthlyPrice,
  );
  const quarterlyPricing = computePriceBreakdown(
    plan.quarterlyPrice,
    gstRef,
    3,
    plan.originalQuarterlyPrice,
  );
  const annualPricing = computePriceBreakdown(
    plan.annualPrice,
    gstRef,
    12,
    plan.originalAnnualPrice,
  );

  const availableBillingCycles = [];
  if (monthlyPricing) availableBillingCycles.push("MONTHLY");
  if (quarterlyPricing) availableBillingCycles.push("QUARTERLY");
  if (annualPricing) availableBillingCycles.push("ANNUAL");

  const isSelfServePurchasable =
    plan.status === "ACTIVE" &&
    plan.planType !== "CUSTOM" &&
    plan.visibility !== "ADMIN_ONLY" &&
    (!offerExpired || isCurrentPlan);

  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    description: plan.description,
    status: plan.status,
    planType: plan.planType,
    visibility: plan.visibility,
    sortOrder: plan.sortOrder,
    isPopular: plan.isPopular,
    badgeText: plan.badgeText,
    monthlyPrice: plan.monthlyPrice,
    quarterlyPrice: plan.quarterlyPrice,
    annualPrice: plan.annualPrice,
    originalMonthlyPrice: plan.originalMonthlyPrice,
    originalQuarterlyPrice: plan.originalQuarterlyPrice,
    originalAnnualPrice: plan.originalAnnualPrice,
    offerValidUntil: plan.offerValidUntil,
    offerExpired,
    hasTrial: plan.hasTrial,
    trialDays: plan.trialDays,
    availableBillingCycles,
    pricing: {
      MONTHLY: monthlyPricing,
      QUARTERLY: quarterlyPricing,
      ANNUAL: annualPricing,
    },
    features: mergedFeatures,
    entitlements: structured,
    isCurrentPlan,
    isCustomForTenant,
    isSelfServePurchasable,
    requiresOfflineActivation:
      plan.planType === "CUSTOM" || plan.visibility === "ADMIN_ONLY",
  };
}

/**
 * Formats an active PlanAddOn row for catalog display.
 */
function formatAddOnForCatalog(addOn, gstRef) {
  const cycleMonths =
    addOn.billingCycle === "ANNUAL"
      ? 12
      : addOn.billingCycle === "QUARTERLY"
        ? 3
        : 1;

  return {
    id: addOn.id,
    name: addOn.name,
    slug: addOn.slug,
    description: addOn.description,
    type: addOn.type,
    entitlementKey: addOn.entitlementKey,
    amountPerUnit: addOn.amountPerUnit,
    price: addOn.price,
    billingCycle: addOn.billingCycle,
    sortOrder: addOn.sortOrder,
    pricing: computePriceBreakdown(addOn.price, gstRef, cycleMonths, null),
  };
}

/**
 * Formats a TenantSubscription row into a clean summary object.
 */
export function formatCurrentSubscriptionSummary(sub) {
  if (!sub) return null;

  return {
    id: sub.id,
    tenantId: sub.tenantId,
    planId: sub.planId,
    currentPlan: sub.plan?.name || sub.currentPlan || null,
    planSlug: sub.plan?.slug || null,
    billingCycle: sub.billingCycle,
    subscriptionStatus: sub.subscriptionStatus,
    planActivatedAt: sub.planActivatedAt,
    planPeriodStart: sub.planPeriodStart,
    planPeriodEnd: sub.planPeriodEnd,
    autopayEnabled: sub.autopayEnabled,
    razorpaySubscriptionId: sub.razorpaySubscriptionId,
    pendingPlanId: sub.pendingPlanId,
    pendingBillingCycle: sub.pendingBillingCycle,
    pendingPlan: sub.pendingPlan
      ? {
          id: sub.pendingPlan.id,
          name: sub.pendingPlan.name,
          slug: sub.pendingPlan.slug,
        }
      : null,
    gracePeriodDays: sub.gracePeriodDays,
    gracePeriodEnd: sub.gracePeriodEnd,
    graceDebtDays: sub.graceDebtDays,
    freeUntilDate: sub.freeUntilDate,
    cancelRequestedAt: sub.cancelRequestedAt,
    cancellationReason: sub.cancellationReason,
    dataDeletionDate: sub.dataDeletionDate,
  };
}

/**
 * Public catalog: returns all ACTIVE, PUBLIC, non-expired REGULAR/PROMO plans
 * plus active add-ons and tax context.
 */
export async function listPublicPlansService() {
  const now = new Date();
  const [plans, addOns, gstRef] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        visibility: "PUBLIC",
        planType: { in: ["REGULAR", "PROMO"] },
        OR: [{ offerValidUntil: null }, { offerValidUntil: { gt: now } }],
      },
      orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
    }),
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    calculateGST(100),
  ]);

  return {
    plans: plans.map((p) => formatPlanForCatalog(p, gstRef, { now })),
    addOns: addOns.map((a) => formatAddOnForCatalog(a, gstRef)),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Public single-plan lookup by ID or slug.
 * Supports PUBLIC and HIDDEN_LINK_ONLY active non-expired plans (for promo links).
 */
export async function getPublicPlanByIdService(idOrSlug) {
  const now = new Date();
  const plan = await prisma.subscriptionPlan.findFirst({
    where: {
      OR: [{ id: idOrSlug }, { slug: idOrSlug }],
    },
  });

  if (
    !plan ||
    plan.status !== "ACTIVE" ||
    !["PUBLIC", "HIDDEN_LINK_ONLY"].includes(plan.visibility) ||
    !["REGULAR", "PROMO"].includes(plan.planType) ||
    isPlanOfferExpired(plan, now)
  ) {
    throw new HttpError(
      404,
      "Plan not found or promotional offer has expired.",
      "PLAN_NOT_FOUND",
    );
  }

  const gstRef = await calculateGST(100);

  return {
    plan: formatPlanForCatalog(plan, gstRef, { now }),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Authenticated tenant catalog:
 * - Public active non-expired plans
 * - Tenant's current plan (even if HIDDEN_LINK_ONLY, CUSTOM, INACTIVE, or expired offer)
 * - Any ACTIVE CUSTOM plans specifically created for this tenant (customTenantId === tenantId)
 * - Active add-ons catalog
 * - Current subscription state & trial eligibility
 */
export async function listTenantPlansService(tenantId) {
  const now = new Date();

  const [
    tenant,
    publicPlans,
    customPlansForTenant,
    addOns,
    paidPaymentCount,
    gstRef,
  ] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        email: true,
        status: true,
        subscription: {
          include: {
            plan: true,
            pendingPlan: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
      },
    }),
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        visibility: "PUBLIC",
        planType: { in: ["REGULAR", "PROMO"] },
        OR: [{ offerValidUntil: null }, { offerValidUntil: { gt: now } }],
      },
      orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
    }),
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        planType: "CUSTOM",
        customTenantId: tenantId,
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    prisma.payment.count({
      where: { tenantId, status: "SUCCESS" },
    }),
    calculateGST(100),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  const currentPlanId = sub?.planId || null;

  const normalizedEmail = (tenant.email || "").trim().toLowerCase();
  const trialRegistryEntry = normalizedEmail
    ? await prisma.trialEmailRegistry.findUnique({
        where: { email: normalizedEmail },
      })
    : null;

  const trialEligible = Boolean(
    !trialRegistryEntry &&
    !sub?.planActivatedAt &&
    paidPaymentCount === 0 &&
    (!sub || ["pending", "inactive"].includes(sub.subscriptionStatus)),
  );

  const seenPlanIds = new Set();
  const formattedPlans = [];

  for (const p of publicPlans) {
    seenPlanIds.add(p.id);
    formattedPlans.push(
      formatPlanForCatalog(p, gstRef, {
        isCurrentPlan: p.id === currentPlanId,
        isCustomForTenant: false,
        now,
      }),
    );
  }

  if (sub?.plan && !seenPlanIds.has(sub.plan.id)) {
    seenPlanIds.add(sub.plan.id);
    formattedPlans.unshift(
      formatPlanForCatalog(sub.plan, gstRef, {
        isCurrentPlan: true,
        isCustomForTenant: sub.plan.customTenantId === tenantId,
        now,
      }),
    );
  }

  for (const cp of customPlansForTenant) {
    if (!seenPlanIds.has(cp.id)) {
      seenPlanIds.add(cp.id);
      formattedPlans.push(
        formatPlanForCatalog(cp, gstRef, {
          isCurrentPlan: cp.id === currentPlanId,
          isCustomForTenant: true,
          now,
        }),
      );
    }
  }

  return {
    plans: formattedPlans,
    addOns: addOns.map((a) => formatAddOnForCatalog(a, gstRef)),
    trialEligible,
    currentSubscription: formatCurrentSubscriptionSummary(sub),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Starts an instant, cardless free trial on a trial-enabled plan.
 */
export async function startTrialService(tenantId, { planId }, meta = {}) {
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );

    const [tenant, plan, paidCount] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: true },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
      tx.payment.count({
        where: { tenantId, status: "SUCCESS" },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    assertPlanPurchasable(plan, { isSamePlanRenewal: false, now });

    if (!plan.hasTrial || (plan.trialDays || 0) <= 0) {
      throw new HttpError(
        400,
        `The "${plan.name}" plan does not offer a free trial.`,
        "PLAN_NO_TRIAL",
      );
    }

    const sub = tenant.subscription;
    if (
      sub?.planActivatedAt ||
      paidCount > 0 ||
      (sub && !["pending", "inactive"].includes(sub.subscriptionStatus))
    ) {
      throw new HttpError(
        403,
        "Free trial is only available for new accounts that have not previously started a trial or subscription.",
        "TRIAL_NOT_ELIGIBLE",
      );
    }

    const normalizedEmail = (tenant.email || "").trim().toLowerCase();
    if (!normalizedEmail) {
      throw new HttpError(
        400,
        "A valid tenant email address is required to start a free trial.",
        "EMAIL_REQUIRED",
      );
    }

    const existingTrialEmail = await tx.trialEmailRegistry.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingTrialEmail) {
      throw new HttpError(
        403,
        "A free trial has already been claimed with this email address.",
        "TRIAL_ALREADY_USED",
      );
    }

    await tx.trialEmailRegistry.create({
      data: {
        email: normalizedEmail,
        usedAt: now,
      },
    });

    const trialDays = Number(plan.trialDays || 14);
    const periodStart = now;
    const periodEnd = addDays(now, trialDays);

    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      await tx.tenant.update({
        where: { id: tenantId },
        data: { status: "APPROVED" },
      });
    }

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle: "MONTHLY",
        subscriptionStatus: "trialing",
        planPeriodStart: periodStart,
        planPeriodEnd: periodEnd,
        autopayEnabled: false,
        razorpaySubscriptionId: null,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle: "MONTHLY",
        subscriptionStatus: "trialing",
        planPeriodStart: periodStart,
        planPeriodEnd: periodEnd,
        autopayEnabled: false,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true, slug: true } },
      },
    });

    return { tenant, plan, updatedSub, trialDays, periodEnd };
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName:
      meta.actorName || result.tenant.businessName || result.tenant.email,
    action: AuditAction.TRIAL_STARTED,
    module: AuditModule.BILLING,
    targetId: result.plan.id,
    targetRef: result.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: result.plan.id,
      planName: result.plan.name,
      planSlug: result.plan.slug,
      trialDays: result.trialDays,
      trialEndsAt: result.periodEnd,
    },
  });

  await createSuperAdminNotification({
    type: "trial_started",
    title: "Free Trial Started",
    message: `${result.tenant.businessName || result.tenant.email} started a ${
      result.trialDays
    }-day free trial on the ${result.plan.name} plan.`,
    tenantId,
    metadata: {
      planId: result.plan.id,
      planName: result.plan.name,
      trialDays: result.trialDays,
      trialEndsAt: result.periodEnd,
    },
  });

  return {
    subscription: formatCurrentSubscriptionSummary(result.updatedSub),
    plan: {
      id: result.plan.id,
      name: result.plan.name,
      slug: result.plan.slug,
    },
    trialDays: result.trialDays,
    trialEndsAt: result.periodEnd,
  };
}

/**
 * Schedules a plan or billing-cycle change to take effect at the end of the
 * current paid billing period (no proration).
 */
export async function schedulePlanChangeService(
  tenantId,
  { planId, billingCycle },
  meta = {},
) {
  const now = new Date();

  const [tenant, targetPlan] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    }),
    prisma.subscriptionPlan.findUnique({
      where: { id: planId },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  if (
    !sub ||
    !["active", "cancel_at_period_end"].includes(sub.subscriptionStatus) ||
    !sub.planPeriodEnd ||
    new Date(sub.planPeriodEnd).getTime() <= now.getTime()
  ) {
    throw new HttpError(
      409,
      "Scheduled plan changes are only available for active paid subscriptions with an ongoing billing period.",
      "SUBSCRIPTION_NOT_ACTIVE",
    );
  }

  assertPlanPurchasable(targetPlan, { isSamePlanRenewal: false, now });
  getPlanPriceForCycle(targetPlan, billingCycle);

  if (sub.planId === targetPlan.id && sub.billingCycle === billingCycle) {
    throw new HttpError(
      409,
      "You are already on this plan and billing cycle.",
      "ALREADY_ON_PLAN_CYCLE",
    );
  }

  const updatedSub = await prisma.tenantSubscription.update({
    where: { tenantId },
    data: {
      pendingPlanId: targetPlan.id,
      pendingBillingCycle: billingCycle,
    },
    include: {
      plan: true,
      pendingPlan: { select: { id: true, name: true, slug: true } },
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.businessName || tenant.email,
    action: AuditAction.PLAN_CHANGE_SCHEDULED,
    module: AuditModule.BILLING,
    targetId: targetPlan.id,
    targetRef: targetPlan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      fromPlanId: sub.planId,
      fromPlanName: sub.plan?.name || sub.currentPlan,
      fromBillingCycle: sub.billingCycle,
      toPlanId: targetPlan.id,
      toPlanName: targetPlan.name,
      toBillingCycle: billingCycle,
      effectiveAt: sub.planPeriodEnd,
    },
  });

  return {
    subscription: formatCurrentSubscriptionSummary(updatedSub),
    effectiveAt: sub.planPeriodEnd,
  };
}

/**
 * Cancels a previously scheduled period-end plan change.
 */
export async function clearScheduledPlanChangeService(tenantId, meta = {}) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      subscription: {
        include: {
          plan: true,
          pendingPlan: { select: { id: true, name: true, slug: true } },
        },
      },
    },
  });

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  if (!sub?.pendingPlanId) {
    throw new HttpError(
      409,
      "There is no scheduled plan change to cancel.",
      "NO_PENDING_PLAN_CHANGE",
    );
  }

  const previousPending = {
    pendingPlanId: sub.pendingPlanId,
    pendingPlanName: sub.pendingPlan?.name || null,
    pendingBillingCycle: sub.pendingBillingCycle,
  };

  const updatedSub = await prisma.tenantSubscription.update({
    where: { tenantId },
    data: {
      pendingPlanId: null,
      pendingBillingCycle: null,
    },
    include: {
      plan: true,
      pendingPlan: { select: { id: true, name: true, slug: true } },
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.businessName || tenant.email,
    action: AuditAction.PLAN_CHANGE_CANCELLED,
    module: AuditModule.BILLING,
    targetId: previousPending.pendingPlanId,
    targetRef: previousPending.pendingPlanName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: previousPending,
  });

  return {
    subscription: formatCurrentSubscriptionSummary(updatedSub),
  };
}
```

**REPLACE WITH:**
```javascript
function extractAddOnUnits(addOn) {
  const raw = addOn?.entitlementValue ?? addOn?.amountPerUnit;
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (typeof raw === "string" && raw.trim() !== "" && !Number.isNaN(Number(raw))) {
    return Number(raw);
  }
  if (raw && typeof raw === "object") {
    return Number(raw.amount ?? raw.value ?? 1);
  }
  return 1;
}

/**
 * Merges a plan's stored entitlements JSON with ENTITLEMENT_ARRAY defaults so every
 * entitlement key is guaranteed present.
 */
function buildPlanEntitlements(entitlementsJson) {
  const raw =
    entitlementsJson &&
    typeof entitlementsJson === "object" &&
    !Array.isArray(entitlementsJson)
      ? entitlementsJson
      : {};

  const mergedFeatures = {};
  const structured = [];

  for (const key of ENTITLEMENT_ARRAY) {
    const def = ENTITLEMENT_MAP[key];
    if (!def) continue;
    const val = raw[key] !== undefined ? raw[key] : def.default;
    mergedFeatures[key] = val;
    structured.push({
      key: def.key,
      label: def.label,
      category: def.category,
      type: def.type,
      unit: def.unit || null,
      value: val,
    });
  }

  return { mergedFeatures, structured };
}

/**
 * Formats a SubscriptionPlan row for public or tenant catalog consumption.
 */
function formatPlanForCatalog(
  plan,
  gstRef,
  { isCurrentPlan = false, isCustomForTenant = false, now = new Date() } = {},
) {
  const { mergedFeatures, structured } = buildPlanEntitlements(
    plan.entitlements ?? plan.features,
  );
  const offerExpired = isPlanOfferExpired(plan, now);

  const monthlyPricing = computePriceBreakdown(
    plan.monthlyPrice,
    gstRef,
    1,
    plan.originalPrice,
  );
  const quarterlyPricing = computePriceBreakdown(
    plan.quarterlyPrice,
    gstRef,
    3,
    plan.originalPrice ? Number(plan.originalPrice) * 3 : null,
  );
  const annualPricing = computePriceBreakdown(
    plan.annualPrice,
    gstRef,
    12,
    plan.originalPrice ? Number(plan.originalPrice) * 12 : null,
  );

  const availableBillingCycles = [];
  if (monthlyPricing) availableBillingCycles.push("MONTHLY");
  if (quarterlyPricing) availableBillingCycles.push("QUARTERLY");
  if (annualPricing) availableBillingCycles.push("ANNUAL");

  const isSelfServePurchasable =
    plan.status === "ACTIVE" &&
    plan.planType !== "CUSTOM" &&
    plan.visibility !== "ADMIN_ONLY" &&
    (!offerExpired || isCurrentPlan);

  const derivedSlug = plan.name
    ? plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
    : plan.id;

  return {
    id: plan.id,
    name: plan.name,
    slug: derivedSlug,
    description: plan.description,
    status: plan.status,
    planType: plan.planType,
    visibility: plan.visibility,
    sortOrder: plan.sortOrder,
    isPopular: Boolean(plan.badgeText),
    badgeText: plan.badgeText,
    monthlyPrice: plan.monthlyPrice,
    quarterlyPrice: plan.quarterlyPrice,
    annualPrice: plan.annualPrice,
    originalPrice: plan.originalPrice,
    originalMonthlyPrice: plan.originalPrice,
    originalQuarterlyPrice: plan.originalPrice
      ? Number(plan.originalPrice) * 3
      : null,
    originalAnnualPrice: plan.originalPrice
      ? Number(plan.originalPrice) * 12
      : null,
    offerValidUntil: plan.offerValidUntil,
    offerExpired,
    hasTrial: plan.hasTrial,
    trialDays: plan.trialDays,
    trialRequiresCard: plan.trialRequiresCard,
    availableBillingCycles,
    pricing: {
      MONTHLY: monthlyPricing,
      QUARTERLY: quarterlyPricing,
      ANNUAL: annualPricing,
    },
    features: mergedFeatures,
    entitlements: structured,
    isCurrentPlan,
    isCustomForTenant,
    isSelfServePurchasable,
    requiresOfflineActivation:
      plan.planType === "CUSTOM" || plan.visibility === "ADMIN_ONLY",
  };
}

/**
 * Formats an active PlanAddOn row for catalog display.
 */
function formatAddOnForCatalog(addOn, gstRef) {
  const cycleMonths =
    addOn.billingCycle === "ANNUAL"
      ? 12
      : addOn.billingCycle === "QUARTERLY"
        ? 3
        : 1;

  return {
    id: addOn.id,
    name: addOn.name,
    key: addOn.key,
    slug: addOn.key,
    description: addOn.description,
    type: addOn.type,
    entitlementKey: addOn.entitlementKey,
    entitlementValue: addOn.entitlementValue,
    amountPerUnit: extractAddOnUnits(addOn),
    price: addOn.price,
    billingCycle: addOn.billingCycle,
    sortOrder: addOn.sortOrder,
    pricing: computePriceBreakdown(addOn.price, gstRef, cycleMonths, null),
  };
}

/**
 * Formats a TenantSubscription row into a clean summary object.
 */
export function formatCurrentSubscriptionSummary(sub) {
  if (!sub) return null;

  const planName = sub.plan?.name || sub.currentPlan || null;

  return {
    id: sub.tenantId,
    tenantId: sub.tenantId,
    planId: sub.planId,
    currentPlan: planName,
    planSlug: planName
      ? planName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      : null,
    billingCycle: sub.billingCycle,
    subscriptionStatus: sub.subscriptionStatus,
    planActivatedAt: sub.planActivatedAt,
    planPeriodStart: sub.planPeriodStart,
    planPeriodEnd: sub.planPeriodEnd,
    autopayEnabled: sub.autopayEnabled,
    razorpaySubscriptionId: sub.razorpaySubscriptionId,
    pendingPlanId: sub.pendingPlanId,
    pendingBillingCycle: sub.pendingBillingCycle,
    pendingPlan: sub.pendingPlan
      ? {
          id: sub.pendingPlan.id,
          name: sub.pendingPlan.name,
          slug: sub.pendingPlan.name
            ? sub.pendingPlan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
            : null,
        }
      : null,
    gracePeriodDays: sub.gracePeriodDays,
    gracePeriodEnd: sub.gracePeriodEnd,
    graceDebtDays: sub.graceDebtDays,
    freeUntilDate: sub.freeUntilDate,
    cancelRequestedAt: sub.cancelRequestedAt,
    cancellationReason: sub.cancellationReason,
    dataDeletionDate: sub.dataDeletionDate,
  };
}

/**
 * Public catalog: returns all ACTIVE, PUBLIC, non-expired REGULAR/PROMO plans
 * plus active add-ons and tax context.
 */
export async function listPublicPlansService() {
  const now = new Date();
  const [plans, addOns, gstRef] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        visibility: "PUBLIC",
        planType: { in: ["REGULAR", "PROMO"] },
        OR: [{ offerValidUntil: null }, { offerValidUntil: { gt: now } }],
      },
      orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
    }),
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    calculateGST(100),
  ]);

  return {
    plans: plans.map((p) => formatPlanForCatalog(p, gstRef, { now })),
    addOns: addOns.map((a) => formatAddOnForCatalog(a, gstRef)),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Public single-plan lookup by ID or name.
 * Supports PUBLIC and HIDDEN_LINK_ONLY active non-expired plans (for promo links).
 */
export async function getPublicPlanByIdService(idOrSlug) {
  const now = new Date();
  const plan = await prisma.subscriptionPlan.findFirst({
    where: {
      OR: [
        { id: idOrSlug },
        { name: { equals: idOrSlug, mode: "insensitive" } },
      ],
    },
  });

  if (
    !plan ||
    plan.status !== "ACTIVE" ||
    !["PUBLIC", "HIDDEN_LINK_ONLY"].includes(plan.visibility) ||
    !["REGULAR", "PROMO"].includes(plan.planType) ||
    isPlanOfferExpired(plan, now)
  ) {
    throw new HttpError(
      404,
      "Plan not found or promotional offer has expired.",
      "PLAN_NOT_FOUND",
    );
  }

  const gstRef = await calculateGST(100);

  return {
    plan: formatPlanForCatalog(plan, gstRef, { now }),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Authenticated tenant catalog:
 * - Public active non-expired plans
 * - Tenant's current plan (even if HIDDEN_LINK_ONLY, CUSTOM, INACTIVE, or expired offer)
 * - Any ACTIVE CUSTOM plans specifically created for this tenant (customTenantId === tenantId)
 * - Active add-ons catalog
 * - Current subscription state & trial eligibility
 */
export async function listTenantPlansService(tenantId) {
  const now = new Date();

  const [
    tenant,
    publicPlans,
    customPlansForTenant,
    addOns,
    paidPaymentCount,
    gstRef,
  ] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        email: true,
        status: true,
        subscription: {
          include: {
            plan: true,
            pendingPlan: {
              select: { id: true, name: true },
            },
          },
        },
      },
    }),
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        visibility: "PUBLIC",
        planType: { in: ["REGULAR", "PROMO"] },
        OR: [{ offerValidUntil: null }, { offerValidUntil: { gt: now } }],
      },
      orderBy: [{ sortOrder: "asc" }, { monthlyPrice: "asc" }],
    }),
    prisma.subscriptionPlan.findMany({
      where: {
        status: "ACTIVE",
        planType: "CUSTOM",
        customTenantId: tenantId,
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    prisma.payment.count({
      where: { tenantId, status: "SUCCESS" },
    }),
    calculateGST(100),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  const currentPlanId = sub?.planId || null;

  const normalizedEmail = (tenant.email || "").trim().toLowerCase();
  const trialRegistryEntry = normalizedEmail
    ? await prisma.trialEmailRegistry.findUnique({
        where: { email: normalizedEmail },
      })
    : null;

  const trialEligible = Boolean(
    !trialRegistryEntry &&
    !sub?.planActivatedAt &&
    paidPaymentCount === 0 &&
    (!sub || ["pending", "inactive", "expired"].includes(sub.subscriptionStatus)),
  );

  const seenPlanIds = new Set();
  const formattedPlans = [];

  for (const p of publicPlans) {
    seenPlanIds.add(p.id);
    formattedPlans.push(
      formatPlanForCatalog(p, gstRef, {
        isCurrentPlan: p.id === currentPlanId,
        isCustomForTenant: false,
        now,
      }),
    );
  }

  if (sub?.plan && !seenPlanIds.has(sub.plan.id)) {
    seenPlanIds.add(sub.plan.id);
    formattedPlans.unshift(
      formatPlanForCatalog(sub.plan, gstRef, {
        isCurrentPlan: true,
        isCustomForTenant: sub.plan.customTenantId === tenantId,
        now,
      }),
    );
  }

  for (const cp of customPlansForTenant) {
    if (!seenPlanIds.has(cp.id)) {
      seenPlanIds.add(cp.id);
      formattedPlans.push(
        formatPlanForCatalog(cp, gstRef, {
          isCurrentPlan: cp.id === currentPlanId,
          isCustomForTenant: true,
          now,
        }),
      );
    }
  }

  return {
    plans: formattedPlans,
    addOns: addOns.map((a) => formatAddOnForCatalog(a, gstRef)),
    trialEligible,
    currentSubscription: formatCurrentSubscriptionSummary(sub),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * Starts an instant, cardless free trial on a trial-enabled plan.
 */
export async function startTrialService(tenantId, { planId }, meta = {}) {
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "tenantId" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );

    const [tenant, plan, paidCount] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: true },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
      tx.payment.count({
        where: { tenantId, status: "SUCCESS" },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    assertPlanPurchasable(plan, { isSamePlanRenewal: false, now });

    if (!plan.hasTrial || (plan.trialDays || 0) <= 0) {
      throw new HttpError(
        400,
        `The "${plan.name}" plan does not offer a free trial.`,
        "PLAN_NO_TRIAL",
      );
    }

    const sub = tenant.subscription;
    if (
      sub?.planActivatedAt ||
      paidCount > 0 ||
      (sub && !["pending", "inactive", "expired"].includes(sub.subscriptionStatus))
    ) {
      throw new HttpError(
        403,
        "Free trial is only available for new accounts that have not previously started a trial or subscription.",
        "TRIAL_NOT_ELIGIBLE",
      );
    }

    const normalizedEmail = (tenant.email || "").trim().toLowerCase();
    if (!normalizedEmail) {
      throw new HttpError(
        400,
        "A valid tenant email address is required to start a free trial.",
        "EMAIL_REQUIRED",
      );
    }

    const existingTrialEmail = await tx.trialEmailRegistry.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingTrialEmail) {
      throw new HttpError(
        403,
        "A free trial has already been claimed with this email address.",
        "TRIAL_ALREADY_USED",
      );
    }

    await tx.trialEmailRegistry.create({
      data: {
        email: normalizedEmail,
        usedAt: now,
      },
    });

    const trialDays = Number(plan.trialDays || 14);
    const periodStart = now;
    const periodEnd = addDays(now, trialDays);

    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      await tx.tenant.update({
        where: { id: tenantId },
        data: { status: "APPROVED" },
      });
    }

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle: "MONTHLY",
        subscriptionStatus: "trialing",
        planPeriodStart: periodStart,
        planPeriodEnd: periodEnd,
        autopayEnabled: false,
        razorpaySubscriptionId: null,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle: "MONTHLY",
        subscriptionStatus: "trialing",
        planPeriodStart: periodStart,
        planPeriodEnd: periodEnd,
        autopayEnabled: false,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true } },
      },
    });

    return { tenant, plan, updatedSub, trialDays, periodEnd };
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName:
      meta.actorName || result.tenant.tenantName || result.tenant.email,
    action: AuditAction.TRIAL_STARTED,
    module: AuditModule.BILLING,
    targetId: result.plan.id,
    targetRef: result.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: result.plan.id,
      planName: result.plan.name,
      trialDays: result.trialDays,
      trialEndsAt: result.periodEnd,
    },
  });

  await createSuperAdminNotification({
    type: "trial_started",
    title: "Free Trial Started",
    message: `${result.tenant.tenantName || result.tenant.email} started a ${
      result.trialDays
    }-day free trial on the ${result.plan.name} plan.`,
    tenantId,
    metadata: {
      planId: result.plan.id,
      planName: result.plan.name,
      trialDays: result.trialDays,
      trialEndsAt: result.periodEnd,
    },
  });

  return {
    subscription: formatCurrentSubscriptionSummary(result.updatedSub),
    plan: {
      id: result.plan.id,
      name: result.plan.name,
      slug: result.plan.name
        ? result.plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
        : null,
    },
    trialDays: result.trialDays,
    trialEndsAt: result.periodEnd,
  };
}

/**
 * Schedules a plan or billing-cycle change to take effect at the end of the
 * current paid billing period (no proration).
 */
export async function schedulePlanChangeService(
  tenantId,
  { planId, billingCycle },
  meta = {},
) {
  const now = new Date();

  const [tenant, targetPlan] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        subscription: {
          include: { plan: true },
        },
      },
    }),
    prisma.subscriptionPlan.findUnique({
      where: { id: planId },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  if (
    !sub ||
    !["active", "cancel_at_period_end"].includes(sub.subscriptionStatus) ||
    !sub.planPeriodEnd ||
    new Date(sub.planPeriodEnd).getTime() <= now.getTime()
  ) {
    throw new HttpError(
      409,
      "Scheduled plan changes are only available for active paid subscriptions with an ongoing billing period.",
      "SUBSCRIPTION_NOT_ACTIVE",
    );
  }

  assertPlanPurchasable(targetPlan, { isSamePlanRenewal: false, now });
  getPlanPriceForCycle(targetPlan, billingCycle);

  if (sub.planId === targetPlan.id && sub.billingCycle === billingCycle) {
    throw new HttpError(
      409,
      "You are already on this plan and billing cycle.",
      "ALREADY_ON_PLAN_CYCLE",
    );
  }

  const updatedSub = await prisma.tenantSubscription.update({
    where: { tenantId },
    data: {
      pendingPlanId: targetPlan.id,
      pendingBillingCycle: billingCycle,
    },
    include: {
      plan: true,
      pendingPlan: { select: { id: true, name: true } },
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.tenantName || tenant.email,
    action: AuditAction.PLAN_CHANGE_SCHEDULED,
    module: AuditModule.BILLING,
    targetId: targetPlan.id,
    targetRef: targetPlan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      fromPlanId: sub.planId,
      fromPlanName: sub.plan?.name || sub.currentPlan,
      fromBillingCycle: sub.billingCycle,
      toPlanId: targetPlan.id,
      toPlanName: targetPlan.name,
      toBillingCycle: billingCycle,
      effectiveAt: sub.planPeriodEnd,
    },
  });

  return {
    subscription: formatCurrentSubscriptionSummary(updatedSub),
    effectiveAt: sub.planPeriodEnd,
  };
}

/**
 * Cancels a previously scheduled period-end plan change.
 */
export async function clearScheduledPlanChangeService(tenantId, meta = {}) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: {
      subscription: {
        include: {
          plan: true,
          pendingPlan: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  const sub = tenant.subscription;
  if (!sub?.pendingPlanId) {
    throw new HttpError(
      409,
      "There is no scheduled plan change to cancel.",
      "NO_PENDING_PLAN_CHANGE",
    );
  }

  const previousPending = {
    pendingPlanId: sub.pendingPlanId,
    pendingPlanName: sub.pendingPlan?.name || null,
    pendingBillingCycle: sub.pendingBillingCycle,
  };

  const updatedSub = await prisma.tenantSubscription.update({
    where: { tenantId },
    data: {
      pendingPlanId: null,
      pendingBillingCycle: null,
    },
    include: {
      plan: true,
      pendingPlan: { select: { id: true, name: true } },
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.tenantName || tenant.email,
    action: AuditAction.PLAN_CHANGE_CANCELLED,
    module: AuditModule.BILLING,
    targetId: previousPending.pendingPlanId,
    targetRef: previousPending.pendingPlanName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: previousPending,
  });

  return {
    subscription: formatCurrentSubscriptionSummary(updatedSub),
  };
}
```

---

#### Block 3 of 4 — `generateAndEmailInvoiceBestEffort` & `createPlanOrderService` Payment Inserts

**FIND:**
```javascript
async function generateAndEmailInvoiceBestEffort(invoice, tenant, gstSettings) {
  try {
    const { filePath, fileUrl, url } = await generateInvoicePDF(
      invoice,
      tenant,
      gstSettings,
    );

    if (tenant?.email) {
      await sendInvoiceEmail(tenant.email, {
        businessName: tenant.businessName,
        invoiceNumber: invoice.invoiceNumber,
        planName: invoice.planName || "SudoReply Subscription",
        billingType: invoice.billingCycle,
        baseAmount: invoice.baseAmount,
        taxRate: invoice.taxRate,
        taxAmount: invoice.taxAmount,
        gstPercent: invoice.taxRate,
        gstAmount: invoice.taxAmount,
        gstType: gstSettings?.gstType || null,
        gstNumber: gstSettings?.gstNumber || null,
        sacCode: gstSettings?.sacCode || null,
        totalAmount: invoice.amount,
        paidAt: invoice.paidAt || invoice.createdAt,
        periodStart: invoice.billingPeriodStart,
        periodEnd: invoice.billingPeriodEnd,
        invoiceUrl: fileUrl || url || invoice.invoiceUrl,
        pdfPath: filePath,
      });
    }
  } catch (err) {
    logger.error("Non-fatal invoice PDF/email error", {
      invoiceId: invoice?.id,
      invoiceNumber: invoice?.invoiceNumber,
      tenantId: tenant?.id,
      error: err?.message,
    });
  }
}
```

**REPLACE WITH:**
```javascript
async function generateAndEmailInvoiceBestEffort(invoice, tenant, gstSettings) {
  try {
    const tenantForPdf = {
      ...tenant,
      businessName: tenant?.tenantName || tenant?.businessName || tenant?.email,
    };
    const { filePath, fileUrl, url } = await generateInvoicePDF(
      invoice,
      tenantForPdf,
      gstSettings,
    );

    if (tenant?.email) {
      const gstPercent = Number(invoice.gstPercent ?? 0);
      const gstAmount = Number(invoice.gstAmount ?? 0);
      await sendInvoiceEmail(tenant.email, {
        businessName: tenant.tenantName || tenant.email,
        invoiceNumber: invoice.invoiceNumber,
        planName: invoice.planName || "SudoReply Subscription",
        billingType: invoice.billingCycle,
        baseAmount: Number(invoice.baseAmount ?? invoice.amount ?? 0),
        taxRate: gstPercent,
        taxAmount: gstAmount,
        gstPercent,
        gstAmount,
        gstType: gstSettings?.gstType || null,
        gstNumber: gstSettings?.gstNumber || null,
        sacCode: gstSettings?.sacCode || null,
        totalAmount: Number(invoice.amount ?? 0),
        paidAt: invoice.createdAt,
        periodStart: invoice.billingPeriodStart,
        periodEnd: invoice.billingPeriodEnd,
        invoiceUrl: fileUrl || url || invoice.pdfUrl,
        pdfPath: filePath,
      });
    }
  } catch (err) {
    logger.error("Non-fatal invoice PDF/email error", {
      invoiceId: invoice?.id,
      invoiceNumber: invoice?.invoiceNumber,
      tenantId: tenant?.id,
      error: err?.message,
    });
  }
}
```

---

#### Block 4 of 4 — `createPlanOrderService` DB Writes, `fulfillPlanOrderByOrderId`, `createPlanSubscriptionService`, and `verifyPlanSubscriptionService`

**FIND:**
```javascript
  await prisma.$transaction(async (tx) => {
    await tx.payment.create({
      data: {
        tenantId,
        planId: plan.id,
        purchaseType: "PLAN",
        razorpayOrderId: order.id,
        baseAmount: planGst.baseAmount,
        taxRate: planGst.taxRate,
        taxAmount: planGst.taxAmount,
        amount: planGst.totalAmount,
        currency: "INR",
        status: "PENDING",
        billingCycle,
        metadata: {
          planName: plan.name,
          planSlug: plan.slug,
          billingCycle,
          bundledAddOnCount: bundledLineItems.length,
        },
      },
    });

    for (const li of bundledLineItems) {
      await tx.payment.create({
        data: {
          tenantId,
          addOnId: li.addOn.id,
          purchaseType: li.purchaseType,
          razorpayOrderId: order.id,
          baseAmount: li.gst.baseAmount,
          taxRate: li.gst.taxRate,
          taxAmount: li.gst.taxAmount,
          amount: li.gst.totalAmount,
          currency: "INR",
          status: "PENDING",
          billingCycle: li.billingCycle,
          metadata: {
            bundledWithPlanId: plan.id,
            addOnName: li.addOn.name,
            addOnSlug: li.addOn.slug,
            entitlementKey: li.addOn.entitlementKey,
            amountPerUnit: li.addOn.amountPerUnit,
            quantity: li.quantity,
          },
        },
      });
    }
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    key: process.env.RAZORPAY_KEY_ID,
    planId: plan.id,
    planName: plan.name,
    billingCycle,
    planBreakdown: {
      baseAmount: planGst.baseAmount,
      taxRate: planGst.taxRate,
      taxAmount: planGst.taxAmount,
      totalAmount: planGst.totalAmount,
    },
    bundledAddOns: bundledLineItems.map((li) => ({
      addOnId: li.addOn.id,
      name: li.addOn.name,
      type: li.addOn.type,
      quantity: li.quantity,
      baseAmount: li.gst.baseAmount,
      taxAmount: li.gst.taxAmount,
      totalAmount: li.gst.totalAmount,
    })),
    baseAmount: combinedBaseAmount,
    taxRate: planGst.taxRate,
    taxAmount: combinedTaxAmount,
    totalAmount: combinedTotalAmount,
    taxLabel: planGst.taxLabel,
    gstRegistered: planGst.gstRegistered,
    prefill: {
      name: tenant.businessName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Shared idempotent order-fulfillment engine for a PLAN order (and any bundled add-on/top-up rows).
 * Used by both POST /tenant/plans/verify-order and the Razorpay order.paid / payment.captured webhook.
 */
export async function fulfillPlanOrderByOrderId({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMethod = null,
  expectedTenantId = null,
  address = null,
  phone = null,
  meta = {},
}) {
  const existingPayments = await prisma.payment.findMany({
    where: { razorpayOrderId },
    orderBy: { createdAt: "asc" },
  });

  const planPaymentPreview = existingPayments.find(
    (p) => p.purchaseType === "PLAN",
  );

  if (!planPaymentPreview) {
    return { handled: false };
  }

  if (expectedTenantId && planPaymentPreview.tenantId !== expectedTenantId) {
    throw new HttpError(
      403,
      "This payment order does not belong to your account.",
      "ORDER_TENANT_MISMATCH",
    );
  }

  let resolvedPaymentMethod = paymentMethod;
  if (!resolvedPaymentMethod && razorpayPaymentId) {
    try {
      const rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);
      resolvedPaymentMethod = rzpPayment?.method || null;
    } catch (err) {
      logger.warn("Could not fetch payment method from Razorpay", {
        razorpayPaymentId,
        error: err?.message,
      });
    }
  }

  const now = new Date();
  const tenantId = planPaymentPreview.tenantId;

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "payments" WHERE "id" = ${planPaymentPreview.id} FOR UPDATE`,
    );

    const payments = await tx.payment.findMany({
      where: { razorpayOrderId },
      orderBy: { createdAt: "asc" },
    });

    const planPayment = payments.find((p) => p.purchaseType === "PLAN");
    const bundledPayments = payments.filter((p) => p.purchaseType !== "PLAN");

    if (planPayment.status === "SUCCESS") {
      const [currentSub, existingInvoice] = await Promise.all([
        tx.tenantSubscription.findUnique({
          where: { tenantId },
          include: {
            plan: true,
            pendingPlan: { select: { id: true, name: true, slug: true } },
          },
        }),
        tx.invoice.findFirst({
          where: { paymentId: planPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        updatedSub: currentSub,
        planInvoice: existingInvoice,
        bundledInvoices: [],
      };
    }

    const [tenant, plan] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planPayment.planId },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }
    if (!plan) {
      throw new HttpError(404, "Plan not found.", "PLAN_NOT_FOUND");
    }

    const sub = tenant.subscription;
    const previousPlanId = sub?.planId || null;
    const previousPlanName = sub?.plan?.name || sub?.currentPlan || null;
    const oldRazorpaySubscriptionId = sub?.razorpaySubscriptionId || null;

    const billingCycle = planPayment.billingCycle || "MONTHLY";
    const activation = computeActivationPeriod({
      sub,
      newPlan: plan,
      billingCycle,
      now,
    });

    const tenantUpdateData = {};
    if (address) tenantUpdateData.address = address.trim();
    if (phone) tenantUpdateData.phone = phone.trim();
    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      tenantUpdateData.status = "APPROVED";
    }

    const updatedTenant =
      Object.keys(tenantUpdateData).length > 0
        ? await tx.tenant.update({
            where: { id: tenantId },
            data: tenantUpdateData,
          })
        : tenant;

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: sub?.planActivatedAt || now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: false,
        razorpaySubscriptionId: null,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: false,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true, slug: true } },
      },
    });

    await tx.cancellationSurvey.deleteMany({ where: { tenantId } });

    const planInvoiceNumber = await generateInvoiceNumber(tx);
    const planInvoiceUrl = `/invoices/${planInvoiceNumber}.pdf`;

    await tx.payment.update({
      where: { id: planPayment.id },
      data: {
        razorpayPaymentId,
        razorpaySignature,
        status: "SUCCESS",
        paymentMethod: resolvedPaymentMethod,
        invoiceNumber: planInvoiceNumber,
        invoiceUrl: planInvoiceUrl,
      },
    });

    const planInvoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber: planInvoiceNumber,
        paymentId: planPayment.id,
        planSlug: plan.slug,
        planName: plan.name,
        billingCycle,
        purchaseType: "PLAN",
        baseAmount: planPayment.baseAmount,
        taxRate: planPayment.taxRate,
        taxAmount: planPayment.taxAmount,
        amount: planPayment.amount,
        currency: planPayment.currency || "INR",
        status: "paid",
        paidAt: now,
        billingPeriodStart: activation.periodStart,
        billingPeriodEnd: activation.periodEnd,
        invoiceUrl: planInvoiceUrl,
      },
    });

    const bundledInvoices = [];
    const fulfilledAddOns = [];

    for (const bp of bundledPayments) {
      if (bp.status === "SUCCESS") continue;

      const addOn = bp.addOnId
        ? await tx.planAddOn.findUnique({ where: { id: bp.addOnId } })
        : null;

      const quantity = Math.max(1, Number(bp.metadata?.quantity || 1));
      const bundledInvNumber = await generateInvoiceNumber(tx);
      const bundledInvUrl = `/invoices/${bundledInvNumber}.pdf`;
      const bundledRzpPaymentId = `${razorpayPaymentId}:BUNDLED:${bp.id}`;

      await tx.payment.update({
        where: { id: bp.id },
        data: {
          razorpayPaymentId: bundledRzpPaymentId,
          razorpaySignature,
          status: "SUCCESS",
          paymentMethod: resolvedPaymentMethod,
          invoiceNumber: bundledInvNumber,
          invoiceUrl: bundledInvUrl,
        },
      });

      if (bp.purchaseType === "TOPUP" || addOn?.type === "ONE_TIME_TOPUP") {
        const entitlementKey =
          addOn?.entitlementKey || bp.metadata?.entitlementKey;
        const amountPerUnit = Number(
          addOn?.amountPerUnit ?? bp.metadata?.amountPerUnit ?? 0,
        );
        const totalCredits = amountPerUnit * quantity;

        if (entitlementKey && totalCredits > 0) {
          await grantCredits(tenantId, entitlementKey, totalCredits, tx);
        }

        const topupInvoice = await tx.invoice.create({
          data: {
            tenantId,
            invoiceNumber: bundledInvNumber,
            paymentId: bp.id,
            planSlug: addOn?.slug || bp.metadata?.addOnSlug || "topup",
            planName: addOn?.name || bp.metadata?.addOnName || "Credit Top-Up",
            billingCycle: "ONE_TIME",
            purchaseType: "TOPUP",
            baseAmount: bp.baseAmount,
            taxRate: bp.taxRate,
            taxAmount: bp.taxAmount,
            amount: bp.amount,
            currency: bp.currency || "INR",
            status: "paid",
            paidAt: now,
            billingPeriodStart: now,
            billingPeriodEnd: null,
            invoiceUrl: bundledInvUrl,
          },
        });

        bundledInvoices.push(topupInvoice);
        fulfilledAddOns.push({
          purchaseType: "TOPUP",
          addOnId: addOn?.id || bp.addOnId,
          addOnName: addOn?.name || bp.metadata?.addOnName,
          entitlementKey,
          quantity,
          totalCredits,
          amount: bp.amount,
          invoiceNumber: bundledInvNumber,
        });
      } else {
        const addOnCycle =
          addOn?.billingCycle || bp.billingCycle || billingCycle;
        const addOnExpiresAt =
          addOnCycle === billingCycle
            ? activation.periodEnd
            : addCycleDuration(now, addOnCycle);

        await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOn?.id || bp.addOnId,
            quantity,
            status: "active",
            source: "PURCHASE",
            startsAt: now,
            expiresAt: addOnExpiresAt,
          },
        });

        const addOnInvoice = await tx.invoice.create({
          data: {
            tenantId,
            invoiceNumber: bundledInvNumber,
            paymentId: bp.id,
            planSlug: addOn?.slug || bp.metadata?.addOnSlug || "addon",
            planName: addOn?.name || bp.metadata?.addOnName || "Plan Add-On",
            billingCycle: addOnCycle,
            purchaseType: "ADDON",
            baseAmount: bp.baseAmount,
            taxRate: bp.taxRate,
            taxAmount: bp.taxAmount,
            amount: bp.amount,
            currency: bp.currency || "INR",
            status: "paid",
            paidAt: now,
            billingPeriodStart: now,
            billingPeriodEnd: addOnExpiresAt,
            invoiceUrl: bundledInvUrl,
          },
        });

        bundledInvoices.push(addOnInvoice);
        fulfilledAddOns.push({
          purchaseType: "ADDON",
          addOnId: addOn?.id || bp.addOnId,
          addOnName: addOn?.name || bp.metadata?.addOnName,
          entitlementKey: addOn?.entitlementKey || bp.metadata?.entitlementKey,
          quantity,
          expiresAt: addOnExpiresAt,
          amount: bp.amount,
          invoiceNumber: bundledInvNumber,
        });
      }
    }

    return {
      alreadyProcessed: false,
      updatedTenant,
      updatedSub,
      plan,
      billingCycle,
      activation,
      previousPlanId,
      previousPlanName,
      oldRazorpaySubscriptionId,
      planPayment,
      planInvoice,
      bundledInvoices,
      fulfilledAddOns,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      handled: true,
      alreadyProcessed: true,
      subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
      invoice: txResult.planInvoice,
    };
  }

  if (txResult.oldRazorpaySubscriptionId) {
    await cancelRazorpaySubscriptionBestEffort(
      txResult.oldRazorpaySubscriptionId,
      { atCycleEnd: false },
    );
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailInvoiceBestEffort(
    txResult.planInvoice,
    txResult.updatedTenant,
    gstSettings,
  );
  for (const bInv of txResult.bundledInvoices) {
    await generateAndEmailInvoiceBestEffort(
      bInv,
      txResult.updatedTenant,
      gstSettings,
    );
  }

  const actorName =
    meta.actorName ||
    txResult.updatedTenant.businessName ||
    txResult.updatedTenant.email;

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.planPayment.id,
    targetRef: txResult.planInvoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.planPayment.amount,
      invoiceNumber: txResult.planInvoice.invoiceNumber,
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: resolvedPaymentMethod,
      bundledItemsCount: txResult.fulfilledAddOns.length,
    },
  });

  const isPlanSwitch = Boolean(
    txResult.previousPlanId && txResult.previousPlanId !== txResult.plan.id,
  );

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: isPlanSwitch
      ? AuditAction.PLAN_CHANGED
      : AuditAction.PLAN_ACTIVATED,
    module: AuditModule.BILLING,
    targetId: txResult.plan.id,
    targetRef: txResult.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      previousPlanId: txResult.previousPlanId,
      previousPlanName: txResult.previousPlanName,
      newPlanId: txResult.plan.id,
      newPlanName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      periodStart: txResult.activation.periodStart,
      periodEnd: txResult.activation.periodEnd,
      wasExtended: txResult.activation.wasExtended,
      debtDaysDeducted: txResult.activation.debtDaysDeducted,
      debtForgiven: txResult.activation.debtForgiven,
    },
  });

  for (const item of txResult.fulfilledAddOns) {
    await logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName,
      action:
        item.purchaseType === "TOPUP"
          ? AuditAction.TOPUP_PURCHASED
          : AuditAction.ADDON_PURCHASED,
      module: AuditModule.BILLING,
      targetId: item.addOnId,
      targetRef: item.addOnName,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: item,
    });
  }

  await createSuperAdminNotification({
    type: "payment_received",
    title: txResult.activation.wasExtended
      ? "Plan Extended"
      : isPlanSwitch
        ? "Plan Switched"
        : "New Plan Activated",
    message: `${
      txResult.updatedTenant.businessName || txResult.updatedTenant.email
    } paid ₹${txResult.planInvoice.amount} for the ${txResult.plan.name} (${
      txResult.billingCycle
    }) plan.`,
    tenantId,
    metadata: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.planInvoice.amount,
      invoiceNumber: txResult.planInvoice.invoiceNumber,
      bundledAddOns: txResult.fulfilledAddOns,
    },
  });

  return {
    handled: true,
    alreadyProcessed: false,
    subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
    invoice: txResult.planInvoice,
    bundledInvoices: txResult.bundledInvoices,
    wasExtended: txResult.activation.wasExtended,
    debtDaysDeducted: txResult.activation.debtDaysDeducted,
    debtForgiven: txResult.activation.debtForgiven,
  };
}
```

**REPLACE WITH:**
```javascript
  await prisma.$transaction(async (tx) => {
    await tx.payment.create({
      data: {
        tenantId,
        planId: plan.id,
        planName: plan.name,
        billingType: billingCycle,
        purchaseType: "PLAN",
        razorpayOrderId: order.id,
        baseAmount: planGst.baseAmount,
        gstPercent: planGst.taxRate,
        gstAmount: planGst.taxAmount,
        totalAmount: planGst.totalAmount,
        currency: "INR",
        status: "PENDING",
      },
    });

    for (const li of bundledLineItems) {
      await tx.payment.create({
        data: {
          tenantId,
          addOnId: li.addOn.id,
          planName: li.addOn.name,
          billingType: li.billingCycle,
          purchaseType: li.purchaseType,
          razorpayOrderId: order.id,
          baseAmount: li.gst.baseAmount,
          gstPercent: li.gst.taxRate,
          gstAmount: li.gst.taxAmount,
          totalAmount: li.gst.totalAmount,
          currency: "INR",
          status: "PENDING",
          offlineReference: `QTY:${li.quantity}`,
        },
      });
    }
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    key: process.env.RAZORPAY_KEY_ID,
    planId: plan.id,
    planName: plan.name,
    billingCycle,
    planBreakdown: {
      baseAmount: planGst.baseAmount,
      taxRate: planGst.taxRate,
      taxAmount: planGst.taxAmount,
      totalAmount: planGst.totalAmount,
    },
    bundledAddOns: bundledLineItems.map((li) => ({
      addOnId: li.addOn.id,
      name: li.addOn.name,
      type: li.addOn.type,
      quantity: li.quantity,
      baseAmount: li.gst.baseAmount,
      taxAmount: li.gst.taxAmount,
      totalAmount: li.gst.totalAmount,
    })),
    baseAmount: combinedBaseAmount,
    taxRate: planGst.taxRate,
    taxAmount: combinedTaxAmount,
    totalAmount: combinedTotalAmount,
    taxLabel: planGst.taxLabel,
    gstRegistered: planGst.gstRegistered,
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Shared idempotent order-fulfillment engine for a PLAN order (and any bundled add-on/top-up rows).
 * Used by both POST /tenant/plans/verify-order and the Razorpay order.paid / payment.captured webhook.
 */
export async function fulfillPlanOrderByOrderId({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMethod = null,
  expectedTenantId = null,
  address = null,
  phone = null,
  meta = {},
}) {
  const existingPayments = await prisma.payment.findMany({
    where: { razorpayOrderId },
    orderBy: { createdAt: "asc" },
  });

  const planPaymentPreview = existingPayments.find(
    (p) => p.purchaseType === "PLAN",
  );

  if (!planPaymentPreview) {
    return { handled: false };
  }

  if (expectedTenantId && planPaymentPreview.tenantId !== expectedTenantId) {
    throw new HttpError(
      403,
      "This payment order does not belong to your account.",
      "ORDER_TENANT_MISMATCH",
    );
  }

  let resolvedPaymentMethod = paymentMethod;
  if (!resolvedPaymentMethod && razorpayPaymentId) {
    try {
      const rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);
      resolvedPaymentMethod = rzpPayment?.method || null;
    } catch (err) {
      logger.warn("Could not fetch payment method from Razorpay", {
        razorpayPaymentId,
        error: err?.message,
      });
    }
  }

  const now = new Date();
  const tenantId = planPaymentPreview.tenantId;

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "tenantId" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "payments" WHERE "id" = ${planPaymentPreview.id} FOR UPDATE`,
    );

    const payments = await tx.payment.findMany({
      where: { razorpayOrderId },
      orderBy: { createdAt: "asc" },
    });

    const planPayment = payments.find((p) => p.purchaseType === "PLAN");
    const bundledPayments = payments.filter((p) => p.purchaseType !== "PLAN");

    if (planPayment.status === "SUCCESS") {
      const [currentSub, existingInvoice] = await Promise.all([
        tx.tenantSubscription.findUnique({
          where: { tenantId },
          include: {
            plan: true,
            pendingPlan: { select: { id: true, name: true } },
          },
        }),
        tx.invoice.findFirst({
          where: { paymentId: planPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        updatedSub: currentSub,
        planInvoice: existingInvoice,
        bundledInvoices: [],
      };
    }

    const [tenant, plan] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planPayment.planId },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }
    if (!plan) {
      throw new HttpError(404, "Plan not found.", "PLAN_NOT_FOUND");
    }

    const sub = tenant.subscription;
    const previousPlanId = sub?.planId || null;
    const previousPlanName = sub?.plan?.name || sub?.currentPlan || null;
    const oldRazorpaySubscriptionId = sub?.razorpaySubscriptionId || null;

    const billingCycle = planPayment.billingType || "MONTHLY";
    const activation = computeActivationPeriod({
      sub,
      newPlan: plan,
      billingCycle,
      now,
    });

    const tenantUpdateData = {};
    if (address) tenantUpdateData.address = address.trim();
    if (phone) tenantUpdateData.phone = phone.trim();
    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      tenantUpdateData.status = "APPROVED";
    }

    const updatedTenant =
      Object.keys(tenantUpdateData).length > 0
        ? await tx.tenant.update({
            where: { id: tenantId },
            data: tenantUpdateData,
          })
        : tenant;

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: sub?.planActivatedAt || now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: false,
        razorpaySubscriptionId: null,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: false,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true } },
      },
    });

    await tx.cancellationSurvey.deleteMany({ where: { tenantId } });

    const planInvoiceNumber = generateInvoiceNumber();
    const planInvoiceUrl = `/uploads/invoices/${planInvoiceNumber}.pdf`;

    await tx.payment.update({
      where: { id: planPayment.id },
      data: {
        razorpayPaymentId,
        razorpaySignature,
        status: "SUCCESS",
        paymentMethod: resolvedPaymentMethod,
        paidAt: now,
        invoiceUrl: planInvoiceUrl,
      },
    });

    const planInvoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber: planInvoiceNumber,
        paymentId: planPayment.id,
        planName: plan.name,
        billingCycle,
        purchaseType: "PLAN",
        baseAmount: planPayment.baseAmount,
        gstEnabled: Number(planPayment.gstPercent || 0) > 0,
        gstPercent: planPayment.gstPercent,
        gstAmount: planPayment.gstAmount,
        amount: planPayment.totalAmount,
        currency: planPayment.currency || "INR",
        status: "paid",
        billingPeriodStart: activation.periodStart,
        billingPeriodEnd: activation.periodEnd,
        pdfUrl: planInvoiceUrl,
      },
    });

    const bundledInvoices = [];
    const fulfilledAddOns = [];

    for (const bp of bundledPayments) {
      if (bp.status === "SUCCESS") continue;

      const addOn = bp.addOnId
        ? await tx.planAddOn.findUnique({ where: { id: bp.addOnId } })
        : null;

      const parsedQty = bp.offlineReference?.startsWith("QTY:")
        ? Number(bp.offlineReference.slice(4))
        : Math.round(Number(bp.baseAmount || 0) / Number(addOn?.price || 1));
      const quantity = Math.max(1, Number.isFinite(parsedQty) ? parsedQty : 1);

      const bundledInvNumber = generateInvoiceNumber();
      const bundledInvUrl = `/uploads/invoices/${bundledInvNumber}.pdf`;
      const bundledRzpPaymentId = `${razorpayPaymentId}:BUNDLED:${bp.id}`;

      await tx.payment.update({
        where: { id: bp.id },
        data: {
          razorpayPaymentId: bundledRzpPaymentId,
          razorpaySignature,
          status: "SUCCESS",
          paymentMethod: resolvedPaymentMethod,
          paidAt: now,
          invoiceUrl: bundledInvUrl,
        },
      });

      if (bp.purchaseType === "TOPUP" || addOn?.type === "ONE_TIME_TOPUP") {
        const entitlementKey = addOn?.entitlementKey;
        const amountPerUnit = extractAddOnUnits(addOn);
        const totalCredits = amountPerUnit * quantity;

        if (entitlementKey && totalCredits > 0) {
          await grantCredits(tenantId, entitlementKey, totalCredits, tx);
        }

        const topupInvoice = await tx.invoice.create({
          data: {
            tenantId,
            invoiceNumber: bundledInvNumber,
            paymentId: bp.id,
            addOnId: addOn?.id || bp.addOnId,
            planName: addOn?.name || bp.planName || "Credit Top-Up",
            billingCycle: "ONE_TIME",
            purchaseType: "TOPUP",
            baseAmount: bp.baseAmount,
            gstEnabled: Number(bp.gstPercent || 0) > 0,
            gstPercent: bp.gstPercent,
            gstAmount: bp.gstAmount,
            amount: bp.totalAmount,
            currency: bp.currency || "INR",
            status: "paid",
            billingPeriodStart: now,
            billingPeriodEnd: activation.periodEnd,
            pdfUrl: bundledInvUrl,
          },
        });

        bundledInvoices.push(topupInvoice);
        fulfilledAddOns.push({
          purchaseType: "TOPUP",
          addOnId: addOn?.id || bp.addOnId,
          addOnName: addOn?.name || bp.planName,
          entitlementKey,
          quantity,
          totalCredits,
          amount: bp.totalAmount,
          invoiceNumber: bundledInvNumber,
        });
      } else {
        const addOnCycle =
          addOn?.billingCycle || bp.billingType || billingCycle;
        const addOnExpiresAt =
          addOnCycle === billingCycle
            ? activation.periodEnd
            : addCycleDuration(now, addOnCycle);

        await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOn?.id || bp.addOnId,
            quantity,
            status: "active",
            source: "PURCHASE",
            startsAt: now,
            expiresAt: addOnExpiresAt,
          },
        });

        const addOnInvoice = await tx.invoice.create({
          data: {
            tenantId,
            invoiceNumber: bundledInvNumber,
            paymentId: bp.id,
            addOnId: addOn?.id || bp.addOnId,
            planName: addOn?.name || bp.planName || "Plan Add-On",
            billingCycle: addOnCycle,
            purchaseType: "ADDON",
            baseAmount: bp.baseAmount,
            gstEnabled: Number(bp.gstPercent || 0) > 0,
            gstPercent: bp.gstPercent,
            gstAmount: bp.gstAmount,
            amount: bp.totalAmount,
            currency: bp.currency || "INR",
            status: "paid",
            billingPeriodStart: now,
            billingPeriodEnd: addOnExpiresAt,
            pdfUrl: bundledInvUrl,
          },
        });

        bundledInvoices.push(addOnInvoice);
        fulfilledAddOns.push({
          purchaseType: "ADDON",
          addOnId: addOn?.id || bp.addOnId,
          addOnName: addOn?.name || bp.planName,
          entitlementKey: addOn?.entitlementKey,
          quantity,
          expiresAt: addOnExpiresAt,
          amount: bp.totalAmount,
          invoiceNumber: bundledInvNumber,
        });
      }
    }

    return {
      alreadyProcessed: false,
      updatedTenant,
      updatedSub,
      plan,
      billingCycle,
      activation,
      previousPlanId,
      previousPlanName,
      oldRazorpaySubscriptionId,
      planPayment,
      planInvoice,
      bundledInvoices,
      fulfilledAddOns,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      handled: true,
      alreadyProcessed: true,
      subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
      invoice: txResult.planInvoice,
    };
  }

  if (txResult.oldRazorpaySubscriptionId) {
    await cancelRazorpaySubscriptionBestEffort(
      txResult.oldRazorpaySubscriptionId,
      { atCycleEnd: false },
    );
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailInvoiceBestEffort(
    txResult.planInvoice,
    txResult.updatedTenant,
    gstSettings,
  );
  for (const bInv of txResult.bundledInvoices) {
    await generateAndEmailInvoiceBestEffort(
      bInv,
      txResult.updatedTenant,
      gstSettings,
    );
  }

  const actorName =
    meta.actorName ||
    txResult.updatedTenant.tenantName ||
    txResult.updatedTenant.email;

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.planPayment.id,
    targetRef: txResult.planInvoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.planPayment.totalAmount,
      invoiceNumber: txResult.planInvoice.invoiceNumber,
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: resolvedPaymentMethod,
      bundledItemsCount: txResult.fulfilledAddOns.length,
    },
  });

  const isPlanSwitch = Boolean(
    txResult.previousPlanId && txResult.previousPlanId !== txResult.plan.id,
  );

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: isPlanSwitch
      ? AuditAction.PLAN_CHANGED
      : AuditAction.PLAN_ACTIVATED,
    module: AuditModule.BILLING,
    targetId: txResult.plan.id,
    targetRef: txResult.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      previousPlanId: txResult.previousPlanId,
      previousPlanName: txResult.previousPlanName,
      newPlanId: txResult.plan.id,
      newPlanName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      periodStart: txResult.activation.periodStart,
      periodEnd: txResult.activation.periodEnd,
      wasExtended: txResult.activation.wasExtended,
      debtDaysDeducted: txResult.activation.debtDaysDeducted,
      debtForgiven: txResult.activation.debtForgiven,
    },
  });

  for (const item of txResult.fulfilledAddOns) {
    await logTenantAudit({
      tenantId,
      actorType: meta.actorType || "TENANT",
      actorId: meta.actorId || tenantId,
      actorName,
      action:
        item.purchaseType === "TOPUP"
          ? AuditAction.TOPUP_PURCHASED
          : AuditAction.ADDON_PURCHASED,
      module: AuditModule.BILLING,
      targetId: item.addOnId,
      targetRef: item.addOnName,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: item,
    });
  }

  await createSuperAdminNotification({
    type: "payment_received",
    title: txResult.activation.wasExtended
      ? "Plan Extended"
      : isPlanSwitch
        ? "Plan Switched"
        : "New Plan Activated",
    message: `${
      txResult.updatedTenant.tenantName || txResult.updatedTenant.email
    } paid ₹${txResult.planInvoice.amount} for the ${txResult.plan.name} (${
      txResult.billingCycle
    }) plan.`,
    tenantId,
    metadata: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.planInvoice.amount,
      invoiceNumber: txResult.planInvoice.invoiceNumber,
      bundledAddOns: txResult.fulfilledAddOns,
    },
  });

  return {
    handled: true,
    alreadyProcessed: false,
    subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
    invoice: txResult.planInvoice,
    bundledInvoices: txResult.bundledInvoices,
    wasExtended: txResult.activation.wasExtended,
    debtDaysDeducted: txResult.activation.debtDaysDeducted,
    debtForgiven: txResult.activation.debtForgiven,
  };
}
```

---

#### Block 5 (Final Block in `tenant.plans.service.js`) — `createPlanSubscriptionService` Prefill & `verifyPlanSubscriptionService`

**FIND:**
```javascript
    prefill: {
      name: tenant.businessName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * POST /tenant/plans/verify-subscription
 * Verifies a Razorpay recurring Subscription checkout signature and activates autopay.
 */
export async function verifyPlanSubscriptionService(
  tenantId,
  {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_signature,
    planId,
    billingCycle,
    address,
    phone,
  },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_payment_id}|${razorpay_subscription_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    await logTenantAudit({
      tenantId,
      actorType: "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || null,
      action: AuditAction.PAYMENT_FAILED,
      module: AuditModule.BILLING,
      targetRef: razorpay_subscription_id,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        reason: "Subscription signature verification failed",
        razorpaySubscriptionId: razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
      },
    });

    throw new HttpError(
      400,
      "Subscription verification failed — invalid signature.",
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  let paymentMethod = "autopay";
  try {
    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    paymentMethod = rzpPayment?.method || "autopay";
  } catch (err) {
    logger.warn("Could not fetch subscription payment method from Razorpay", {
      razorpayPaymentId: razorpay_payment_id,
      error: err?.message,
    });
  }

  const now = new Date();

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );

    const existingPayment = await tx.payment.findUnique({
      where: { razorpayPaymentId: razorpay_payment_id },
    });

    if (existingPayment && existingPayment.status === "SUCCESS") {
      const [currentSub, existingInvoice] = await Promise.all([
        tx.tenantSubscription.findUnique({
          where: { tenantId },
          include: {
            plan: true,
            pendingPlan: { select: { id: true, name: true, slug: true } },
          },
        }),
        tx.invoice.findFirst({
          where: { paymentId: existingPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        updatedSub: currentSub,
        invoice: existingInvoice,
      };
    }

    const [tenant, plan] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    const sub = tenant.subscription;
    const isSamePlanRenewal = sub?.planId === plan?.id;
    assertPlanPurchasable(plan, { isSamePlanRenewal, now });

    const baseAmount = getPlanPriceForCycle(plan, billingCycle);
    const gst = await calculateGST(baseAmount);

    const previousPlanId = sub?.planId || null;
    const previousPlanName = sub?.plan?.name || sub?.currentPlan || null;
    const oldRazorpaySubscriptionId =
      sub?.razorpaySubscriptionId &&
      sub.razorpaySubscriptionId !== razorpay_subscription_id
        ? sub.razorpaySubscriptionId
        : null;

    const activation = computeActivationPeriod({
      sub,
      newPlan: plan,
      billingCycle,
      now,
    });

    const tenantUpdateData = {};
    if (address) tenantUpdateData.address = address.trim();
    if (phone) tenantUpdateData.phone = phone.trim();
    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      tenantUpdateData.status = "APPROVED";
    }

    const updatedTenant =
      Object.keys(tenantUpdateData).length > 0
        ? await tx.tenant.update({
            where: { id: tenantId },
            data: tenantUpdateData,
          })
        : tenant;

    const invoiceNumber = await generateInvoiceNumber(tx);
    const invoiceUrl = `/invoices/${invoiceNumber}.pdf`;

    const paymentRecord = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            razorpaySignature: razorpay_signature,
            status: "SUCCESS",
            paymentMethod,
            invoiceNumber,
            invoiceUrl,
          },
        })
      : await tx.payment.create({
          data: {
            tenantId,
            planId: plan.id,
            purchaseType: "PLAN",
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            baseAmount: gst.baseAmount,
            taxRate: gst.taxRate,
            taxAmount: gst.taxAmount,
            amount: gst.totalAmount,
            currency: "INR",
            status: "SUCCESS",
            paymentMethod,
            billingCycle,
            invoiceNumber,
            invoiceUrl,
            notes: razorpay_subscription_id,
            metadata: {
              planName: plan.name,
              planSlug: plan.slug,
              billingCycle,
              razorpaySubscriptionId: razorpay_subscription_id,
            },
          },
        });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: paymentRecord.id,
        planSlug: plan.slug,
        planName: plan.name,
        billingCycle,
        purchaseType: "PLAN",
        baseAmount: gst.baseAmount,
        taxRate: gst.taxRate,
        taxAmount: gst.taxAmount,
        amount: gst.totalAmount,
        currency: "INR",
        status: "paid",
        paidAt: now,
        billingPeriodStart: activation.periodStart,
        billingPeriodEnd: activation.periodEnd,
        invoiceUrl,
      },
    });

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: sub?.planActivatedAt || now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: true,
        razorpaySubscriptionId: razorpay_subscription_id,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: true,
        razorpaySubscriptionId: razorpay_subscription_id,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true, slug: true } },
      },
    });

    await tx.cancellationSurvey.deleteMany({ where: { tenantId } });

    return {
      alreadyProcessed: false,
      updatedTenant,
      updatedSub,
      plan,
      billingCycle,
      activation,
      previousPlanId,
      previousPlanName,
      oldRazorpaySubscriptionId,
      paymentRecord,
      invoice,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      alreadyProcessed: true,
      subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
      invoice: txResult.invoice,
    };
  }

  if (txResult.oldRazorpaySubscriptionId) {
    await cancelRazorpaySubscriptionBestEffort(
      txResult.oldRazorpaySubscriptionId,
      { atCycleEnd: false },
    );
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailInvoiceBestEffort(
    txResult.invoice,
    txResult.updatedTenant,
    gstSettings,
  );

  const actorName =
    meta.actorName ||
    txResult.updatedTenant.businessName ||
    txResult.updatedTenant.email;

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.paymentRecord.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
      razorpayPaymentId: razorpay_payment_id,
      paymentMethod,
      autopay: true,
    },
  });

  const isPlanSwitch = Boolean(
    txResult.previousPlanId && txResult.previousPlanId !== txResult.plan.id,
  );

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: isPlanSwitch
      ? AuditAction.PLAN_CHANGED
      : AuditAction.PLAN_ACTIVATED,
    module: AuditModule.BILLING,
    targetId: txResult.plan.id,
    targetRef: txResult.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      previousPlanId: txResult.previousPlanId,
      previousPlanName: txResult.previousPlanName,
      newPlanId: txResult.plan.id,
      newPlanName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      autopayEnabled: true,
      razorpaySubscriptionId: razorpay_subscription_id,
      periodStart: txResult.activation.periodStart,
      periodEnd: txResult.activation.periodEnd,
      wasExtended: txResult.activation.wasExtended,
      debtDaysDeducted: txResult.activation.debtDaysDeducted,
      debtForgiven: txResult.activation.debtForgiven,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: "Autopay Subscription Activated",
    message: `${
      txResult.updatedTenant.businessName || txResult.updatedTenant.email
    } activated ${txResult.plan.name} (${
      txResult.billingCycle
    } Autopay) — ₹${txResult.invoice.amount}.`,
    tenantId,
    metadata: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
    },
  });

  return {
    alreadyProcessed: false,
    subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
    invoice: txResult.invoice,
    wasExtended: txResult.activation.wasExtended,
    debtDaysDeducted: txResult.activation.debtDaysDeducted,
    debtForgiven: txResult.activation.debtForgiven,
  };
}
```

**REPLACE WITH:**
```javascript
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * POST /tenant/plans/verify-subscription
 * Verifies a Razorpay recurring Subscription checkout signature and activates autopay.
 */
export async function verifyPlanSubscriptionService(
  tenantId,
  {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_signature,
    planId,
    billingCycle,
    address,
    phone,
  },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_payment_id}|${razorpay_subscription_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    await logTenantAudit({
      tenantId,
      actorType: "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || null,
      action: AuditAction.PAYMENT_FAILED,
      module: AuditModule.BILLING,
      targetRef: razorpay_subscription_id,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        reason: "Subscription signature verification failed",
        razorpaySubscriptionId: razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
      },
    });

    throw new HttpError(
      400,
      "Subscription verification failed — invalid signature.",
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  let paymentMethod = "autopay";
  try {
    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    paymentMethod = rzpPayment?.method || "autopay";
  } catch (err) {
    logger.warn("Could not fetch subscription payment method from Razorpay", {
      razorpayPaymentId: razorpay_payment_id,
      error: err?.message,
    });
  }

  const now = new Date();

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "tenantId" FROM "tenant_subscription" WHERE "tenantId" = ${tenantId} FOR UPDATE`,
    );

    const existingPayment = await tx.payment.findUnique({
      where: { razorpayPaymentId: razorpay_payment_id },
    });

    if (existingPayment && existingPayment.status === "SUCCESS") {
      const [currentSub, existingInvoice] = await Promise.all([
        tx.tenantSubscription.findUnique({
          where: { tenantId },
          include: {
            plan: true,
            pendingPlan: { select: { id: true, name: true } },
          },
        }),
        tx.invoice.findFirst({
          where: { paymentId: existingPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        updatedSub: currentSub,
        invoice: existingInvoice,
      };
    }

    const [tenant, plan] = await Promise.all([
      tx.tenant.findUnique({
        where: { id: tenantId },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
      }),
      tx.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    const sub = tenant.subscription;
    const isSamePlanRenewal = sub?.planId === plan?.id;
    assertPlanPurchasable(plan, { isSamePlanRenewal, now });

    const baseAmount = getPlanPriceForCycle(plan, billingCycle);
    const gst = await calculateGST(baseAmount);

    const previousPlanId = sub?.planId || null;
    const previousPlanName = sub?.plan?.name || sub?.currentPlan || null;
    const oldRazorpaySubscriptionId =
      sub?.razorpaySubscriptionId &&
      sub.razorpaySubscriptionId !== razorpay_subscription_id
        ? sub.razorpaySubscriptionId
        : null;

    const activation = computeActivationPeriod({
      sub,
      newPlan: plan,
      billingCycle,
      now,
    });

    const tenantUpdateData = {};
    if (address) tenantUpdateData.address = address.trim();
    if (phone) tenantUpdateData.phone = phone.trim();
    if (["PENDING", "ONBOARDING"].includes(tenant.status)) {
      tenantUpdateData.status = "APPROVED";
    }

    const updatedTenant =
      Object.keys(tenantUpdateData).length > 0
        ? await tx.tenant.update({
            where: { id: tenantId },
            data: tenantUpdateData,
          })
        : tenant;

    const invoiceNumber = generateInvoiceNumber();
    const invoiceUrl = `/uploads/invoices/${invoiceNumber}.pdf`;

    const paymentRecord = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            razorpaySignature: razorpay_signature,
            status: "SUCCESS",
            paymentMethod,
            paidAt: now,
            invoiceUrl,
          },
        })
      : await tx.payment.create({
          data: {
            tenantId,
            planId: plan.id,
            planName: plan.name,
            billingType: billingCycle,
            purchaseType: "PLAN",
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            baseAmount: gst.baseAmount,
            gstPercent: gst.taxRate,
            gstAmount: gst.taxAmount,
            totalAmount: gst.totalAmount,
            currency: "INR",
            status: "SUCCESS",
            paymentMethod,
            paidAt: now,
            invoiceUrl,
            offlineReference: razorpay_subscription_id,
          },
        });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: paymentRecord.id,
        planName: plan.name,
        billingCycle,
        purchaseType: "PLAN",
        baseAmount: gst.baseAmount,
        gstEnabled: Number(gst.taxRate || 0) > 0,
        gstPercent: gst.taxRate,
        gstAmount: gst.taxAmount,
        amount: gst.totalAmount,
        currency: "INR",
        status: "paid",
        billingPeriodStart: activation.periodStart,
        billingPeriodEnd: activation.periodEnd,
        pdfUrl: invoiceUrl,
      },
    });

    const updatedSub = await tx.tenantSubscription.upsert({
      where: { tenantId },
      update: {
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: sub?.planActivatedAt || now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: true,
        razorpaySubscriptionId: razorpay_subscription_id,
        pendingPlanId: null,
        pendingBillingCycle: null,
        gracePeriodEnd: null,
        graceDebtDays: 0,
        graceDebtPlanPrice: null,
        cancelRequestedAt: null,
        cancellationReason: null,
        dataDeletionDate: null,
      },
      create: {
        tenantId,
        planId: plan.id,
        currentPlan: plan.name,
        billingCycle,
        subscriptionStatus: "active",
        planActivatedAt: now,
        planPeriodStart: activation.periodStart,
        planPeriodEnd: activation.periodEnd,
        autopayEnabled: true,
        razorpaySubscriptionId: razorpay_subscription_id,
      },
      include: {
        plan: true,
        pendingPlan: { select: { id: true, name: true } },
      },
    });

    await tx.cancellationSurvey.deleteMany({ where: { tenantId } });

    return {
      alreadyProcessed: false,
      updatedTenant,
      updatedSub,
      plan,
      billingCycle,
      activation,
      previousPlanId,
      previousPlanName,
      oldRazorpaySubscriptionId,
      paymentRecord,
      invoice,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      alreadyProcessed: true,
      subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
      invoice: txResult.invoice,
    };
  }

  if (txResult.oldRazorpaySubscriptionId) {
    await cancelRazorpaySubscriptionBestEffort(
      txResult.oldRazorpaySubscriptionId,
      { atCycleEnd: false },
    );
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailInvoiceBestEffort(
    txResult.invoice,
    txResult.updatedTenant,
    gstSettings,
  );

  const actorName =
    meta.actorName ||
    txResult.updatedTenant.tenantName ||
    txResult.updatedTenant.email;

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.paymentRecord.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
      razorpayPaymentId: razorpay_payment_id,
      paymentMethod,
      autopay: true,
    },
  });

  const isPlanSwitch = Boolean(
    txResult.previousPlanId && txResult.previousPlanId !== txResult.plan.id,
  );

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: isPlanSwitch
      ? AuditAction.PLAN_CHANGED
      : AuditAction.PLAN_ACTIVATED,
    module: AuditModule.BILLING,
    targetId: txResult.plan.id,
    targetRef: txResult.plan.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      previousPlanId: txResult.previousPlanId,
      previousPlanName: txResult.previousPlanName,
      newPlanId: txResult.plan.id,
      newPlanName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      autopayEnabled: true,
      razorpaySubscriptionId: razorpay_subscription_id,
      periodStart: txResult.activation.periodStart,
      periodEnd: txResult.activation.periodEnd,
      wasExtended: txResult.activation.wasExtended,
      debtDaysDeducted: txResult.activation.debtDaysDeducted,
      debtForgiven: txResult.activation.debtForgiven,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: "Autopay Subscription Activated",
    message: `${
      txResult.updatedTenant.tenantName || txResult.updatedTenant.email
    } activated ${txResult.plan.name} (${
      txResult.billingCycle
    } Autopay) — ₹${txResult.invoice.amount}.`,
    tenantId,
    metadata: {
      planId: txResult.plan.id,
      planName: txResult.plan.name,
      billingCycle: txResult.billingCycle,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
    },
  });

  return {
    alreadyProcessed: false,
    subscription: formatCurrentSubscriptionSummary(txResult.updatedSub),
    invoice: txResult.invoice,
    wasExtended: txResult.activation.wasExtended,
    debtDaysDeducted: txResult.activation.debtDaysDeducted,
    debtForgiven: txResult.activation.debtForgiven,
  };
}
```

---

### 2. `backend/src/modules/tenant/addons/tenant.addons.service.js`

#### Block 1 of 2 — Invoice Helper, Formatters, `listTenantAddOnsService`, `createAddOnOrderService`, and `fulfillAddOnOrderByOrderId`

**FIND:**
```javascript
async function generateAndEmailAddOnInvoiceBestEffort(
  invoice,
  tenant,
  gstSettings,
) {
  try {
    const { filePath, fileUrl, url } = await generateInvoicePDF(
      invoice,
      tenant,
      gstSettings,
    );

    if (tenant?.email) {
      await sendInvoiceEmail(tenant.email, {
        businessName: tenant.businessName,
        invoiceNumber: invoice.invoiceNumber,
        planName: invoice.planName || "SudoReply Add-On",
        billingType: invoice.billingCycle,
        baseAmount: invoice.baseAmount,
        taxRate: invoice.taxRate,
        taxAmount: invoice.taxAmount,
        gstPercent: invoice.taxRate,
        gstAmount: invoice.taxAmount,
        gstType: gstSettings?.gstType || null,
        gstNumber: gstSettings?.gstNumber || null,
        sacCode: gstSettings?.sacCode || null,
        totalAmount: invoice.amount,
        paidAt: invoice.paidAt || invoice.createdAt,
        periodStart: invoice.billingPeriodStart,
        periodEnd: invoice.billingPeriodEnd,
        invoiceUrl: fileUrl || url || invoice.invoiceUrl,
        pdfPath: filePath,
      });
    }
  } catch (err) {
    logger.error("Non-fatal add-on invoice PDF/email error", {
      invoiceId: invoice?.id,
      invoiceNumber: invoice?.invoiceNumber,
      tenantId: tenant?.id,
      error: err?.message,
    });
  }
}

function formatAddOnWithTax(addOn, gstRef) {
  const base = Number(addOn.price || 0);
  const taxRate = gstRef.gstRegistered ? Number(gstRef.taxRate || 0) : 0;
  const taxAmount = gstRef.gstRegistered
    ? Math.round(base * (taxRate / 100) * 100) / 100
    : 0;
  const totalAmount = Math.round((base + taxAmount) * 100) / 100;
  const entitlementDef = ENTITLEMENT_MAP[addOn.entitlementKey] || null;

  return {
    id: addOn.id,
    name: addOn.name,
    slug: addOn.slug,
    description: addOn.description,
    type: addOn.type,
    entitlementKey: addOn.entitlementKey,
    entitlementLabel: entitlementDef?.label || addOn.entitlementKey,
    entitlementCategory: entitlementDef?.category || null,
    entitlementUnit: entitlementDef?.unit || null,
    amountPerUnit: addOn.amountPerUnit,
    price: base,
    billingCycle: addOn.billingCycle,
    sortOrder: addOn.sortOrder,
    pricing: {
      baseAmount: base,
      taxRate,
      taxAmount,
      totalAmount,
      currency: gstRef.currency || "INR",
      taxLabel: gstRef.taxLabel || "GST",
      gstRegistered: Boolean(gstRef.gstRegistered),
    },
  };
}

function formatTenantAddOnRow(row, now = new Date()) {
  const isExpiredByDate = Boolean(
    row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime(),
  );
  const isEffective =
    ["active", "cancel_at_period_end"].includes(row.status) && !isExpiredByDate;

  return {
    id: row.id,
    tenantId: row.tenantId,
    addOnId: row.addOnId,
    quantity: row.quantity,
    status: row.status,
    source: row.source,
    razorpaySubscriptionId: row.razorpaySubscriptionId,
    autopayEnabled: Boolean(
      row.razorpaySubscriptionId && row.status === "active",
    ),
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    cancelledAt: row.cancelledAt,
    isEffective,
    totalEntitlementGrant:
      Number(row.addOn?.amountPerUnit || 0) * Number(row.quantity || 1),
    addOn: row.addOn
      ? {
          id: row.addOn.id,
          name: row.addOn.name,
          slug: row.addOn.slug,
          description: row.addOn.description,
          type: row.addOn.type,
          entitlementKey: row.addOn.entitlementKey,
          amountPerUnit: row.addOn.amountPerUnit,
          price: row.addOn.price,
          billingCycle: row.addOn.billingCycle,
        }
      : null,
  };
}

/**
 * GET /tenant/billing/addons
 * Lists the active PlanAddOn catalog, the tenant's purchased/granted TenantAddOn rows,
 * and the tenant's TenantCreditPool balances.
 */
export async function listTenantAddOnsService(tenantId) {
  const now = new Date();

  const [catalog, tenantAddOns, creditPools, sub, gstRef] = await Promise.all([
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    prisma.tenantAddOn.findMany({
      where: { tenantId },
      include: { addOn: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tenantCreditPool.findMany({
      where: { tenantId },
      orderBy: { entitlementKey: "asc" },
    }),
    prisma.tenantSubscription.findUnique({
      where: { tenantId },
    }),
    calculateGST(100),
  ]);

  const formattedRows = tenantAddOns.map((r) => formatTenantAddOnRow(r, now));

  return {
    canPurchase: isBaseSubscriptionOperational(sub, now),
    catalog: catalog.map((a) => formatAddOnWithTax(a, gstRef)),
    activeAddOns: formattedRows.filter((r) => r.isEffective),
    allTenantAddOns: formattedRows,
    creditPools: creditPools.map((cp) => ({
      id: cp.id,
      entitlementKey: cp.entitlementKey,
      entitlementLabel:
        ENTITLEMENT_MAP[cp.entitlementKey]?.label || cp.entitlementKey,
      balance: cp.balance,
      totalPurchased: cp.totalPurchased,
      totalUsed: cp.totalUsed,
      updatedAt: cp.updatedAt,
    })),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * POST /tenant/billing/addons/create-order
 * Creates a one-time Razorpay Order for either a ONE_TIME_TOPUP or a single cycle
 * of a RECURRING add-on.
 */
export async function createAddOnOrderService(
  tenantId,
  { addOnId, quantity = 1 },
) {
  const now = new Date();

  const [tenant, addOn] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    }),
    prisma.planAddOn.findUnique({
      where: { id: addOnId },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  assertBaseSubscriptionOperational(tenant.subscription, now);

  if (!addOn || !addOn.isActive) {
    throw new HttpError(
      404,
      "Add-on not found or is no longer available for purchase.",
      "ADDON_NOT_AVAILABLE",
    );
  }

  const unitPrice = Number(addOn.price || 0);
  if (unitPrice <= 0) {
    throw new HttpError(
      400,
      "Cannot create a payment order for a zero-price add-on.",
      "INVALID_ADDON_PRICE",
    );
  }

  const baseAmount = Math.round(unitPrice * quantity * 100) / 100;
  const gst = await calculateGST(baseAmount);
  const amountInPaise = Math.round(gst.totalAmount * 100);

  const purchaseType = addOn.type === "ONE_TIME_TOPUP" ? "TOPUP" : "ADDON";
  const billingCycle =
    addOn.type === "ONE_TIME_TOPUP" ? "ONE_TIME" : addOn.billingCycle;

  const order = await razorpay.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt: `add_${tenantId.slice(0, 8)}_${Date.now()}`,
    notes: {
      kind: "ADDON_ORDER",
      tenantId,
      addOnId: addOn.id,
      addOnName: addOn.name,
      purchaseType,
      billingCycle,
      quantity: String(quantity),
      baseAmount: String(gst.baseAmount),
      taxRate: String(gst.taxRate),
      taxAmount: String(gst.taxAmount),
      totalAmount: String(gst.totalAmount),
    },
  });

  await prisma.payment.create({
    data: {
      tenantId,
      addOnId: addOn.id,
      purchaseType,
      razorpayOrderId: order.id,
      baseAmount: gst.baseAmount,
      taxRate: gst.taxRate,
      taxAmount: gst.taxAmount,
      amount: gst.totalAmount,
      currency: "INR",
      status: "PENDING",
      billingCycle,
      metadata: {
        addOnName: addOn.name,
        addOnSlug: addOn.slug,
        addOnType: addOn.type,
        entitlementKey: addOn.entitlementKey,
        amountPerUnit: addOn.amountPerUnit,
        quantity,
      },
    },
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    key: process.env.RAZORPAY_KEY_ID,
    addOnId: addOn.id,
    addOnName: addOn.name,
    addOnType: addOn.type,
    purchaseType,
    billingCycle,
    quantity,
    entitlementKey: addOn.entitlementKey,
    totalUnitsGranted: Number(addOn.amountPerUnit || 0) * quantity,
    baseAmount: gst.baseAmount,
    taxRate: gst.taxRate,
    taxAmount: gst.taxAmount,
    totalAmount: gst.totalAmount,
    taxLabel: gst.taxLabel,
    gstRegistered: gst.gstRegistered,
    prefill: {
      name: tenant.businessName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Shared idempotent order-fulfillment helper for standalone ADDON / TOPUP orders.
 * Used by both POST /tenant/billing/addons/verify-order and the Razorpay webhook.
 */
export async function fulfillAddOnOrderByOrderId({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMethod = null,
  expectedTenantId = null,
  meta = {},
}) {
  const existingPayments = await prisma.payment.findMany({
    where: { razorpayOrderId },
    orderBy: { createdAt: "asc" },
  });

  // If this order contains a PLAN payment row, it is a bundled plan order (handled by fulfillPlanOrderByOrderId).
  if (
    existingPayments.length === 0 ||
    existingPayments.some((p) => p.purchaseType === "PLAN")
  ) {
    return { handled: false };
  }

  const targetPaymentPreview = existingPayments[0];
  if (expectedTenantId && targetPaymentPreview.tenantId !== expectedTenantId) {
    throw new HttpError(
      403,
      "This payment order does not belong to your account.",
      "ORDER_TENANT_MISMATCH",
    );
  }

  let resolvedPaymentMethod = paymentMethod;
  if (!resolvedPaymentMethod && razorpayPaymentId) {
    try {
      const rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);
      resolvedPaymentMethod = rzpPayment?.method || null;
    } catch (err) {
      logger.warn("Could not fetch add-on payment method from Razorpay", {
        razorpayPaymentId,
        error: err?.message,
      });
    }
  }

  const now = new Date();
  const tenantId = targetPaymentPreview.tenantId;

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "payments" WHERE "id" = ${targetPaymentPreview.id} FOR UPDATE`,
    );

    const payment = await tx.payment.findUnique({
      where: { id: targetPaymentPreview.id },
    });

    if (payment.status === "SUCCESS") {
      const existingInvoice = await tx.invoice.findFirst({
        where: { paymentId: payment.id },
      });
      return {
        alreadyProcessed: true,
        payment,
        invoice: existingInvoice,
      };
    }

    const [tenant, addOn] = await Promise.all([
      tx.tenant.findUnique({ where: { id: tenantId } }),
      payment.addOnId
        ? tx.planAddOn.findUnique({ where: { id: payment.addOnId } })
        : null,
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    const quantity = Math.max(1, Number(payment.metadata?.quantity || 1));
    const entitlementKey =
      addOn?.entitlementKey || payment.metadata?.entitlementKey;
    const amountPerUnit = Number(
      addOn?.amountPerUnit ?? payment.metadata?.amountPerUnit ?? 0,
    );
    const addOnName =
      addOn?.name || payment.metadata?.addOnName || "Plan Add-On";
    const addOnSlug = addOn?.slug || payment.metadata?.addOnSlug || "addon";

    const invoiceNumber = await generateInvoiceNumber(tx);
    const invoiceUrl = `/invoices/${invoiceNumber}.pdf`;

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        razorpayPaymentId,
        razorpaySignature,
        status: "SUCCESS",
        paymentMethod: resolvedPaymentMethod,
        invoiceNumber,
        invoiceUrl,
      },
    });

    let updatedPool = null;
    let tenantAddOnRecord = null;
    let periodEnd = null;
    const isTopUp =
      payment.purchaseType === "TOPUP" || addOn?.type === "ONE_TIME_TOPUP";

    if (isTopUp) {
      const totalCredits = amountPerUnit * quantity;
      if (!entitlementKey || totalCredits <= 0) {
        throw new HttpError(
          400,
          "Invalid credit top-up configuration.",
          "INVALID_TOPUP_CONFIG",
        );
      }
      updatedPool = await grantCredits(
        tenantId,
        entitlementKey,
        totalCredits,
        tx,
      );
    } else {
      const cycle = addOn?.billingCycle || payment.billingCycle || "MONTHLY";

      const existingManualAddOn = await tx.tenantAddOn.findFirst({
        where: {
          tenantId,
          addOnId: addOn?.id || payment.addOnId,
          razorpaySubscriptionId: null,
          quantity,
          status: { in: ["active", "cancel_at_period_end"] },
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
      });

      if (existingManualAddOn) {
        periodEnd = addCycleDuration(
          new Date(existingManualAddOn.expiresAt),
          cycle,
        );
        tenantAddOnRecord = await tx.tenantAddOn.update({
          where: { id: existingManualAddOn.id },
          data: {
            status: "active",
            cancelledAt: null,
            expiresAt: periodEnd,
          },
          include: { addOn: true },
        });
      } else {
        periodEnd = addCycleDuration(now, cycle);
        tenantAddOnRecord = await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOn?.id || payment.addOnId,
            quantity,
            status: "active",
            source: "PURCHASE",
            startsAt: now,
            expiresAt: periodEnd,
          },
          include: { addOn: true },
        });
      }
    }

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: updatedPayment.id,
        planSlug: addOnSlug,
        planName: addOnName,
        billingCycle: isTopUp
          ? "ONE_TIME"
          : addOn?.billingCycle || payment.billingCycle || "MONTHLY",
        purchaseType: isTopUp ? "TOPUP" : "ADDON",
        baseAmount: updatedPayment.baseAmount,
        taxRate: updatedPayment.taxRate,
        taxAmount: updatedPayment.taxAmount,
        amount: updatedPayment.amount,
        currency: updatedPayment.currency || "INR",
        status: "paid",
        paidAt: now,
        billingPeriodStart: now,
        billingPeriodEnd: periodEnd,
        invoiceUrl,
      },
    });

    return {
      alreadyProcessed: false,
      tenant,
      addOn,
      addOnName,
      entitlementKey,
      amountPerUnit,
      quantity,
      isTopUp,
      updatedPayment,
      invoice,
      updatedPool,
      tenantAddOnRecord,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      handled: true,
      alreadyProcessed: true,
      invoice: txResult.invoice,
    };
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailAddOnInvoiceBestEffort(
    txResult.invoice,
    txResult.tenant,
    gstSettings,
  );

  const actorName =
    meta.actorName || txResult.tenant.businessName || txResult.tenant.email;

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.updatedPayment.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      purchaseType: txResult.isTopUp ? "TOPUP" : "ADDON",
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpayOrderId,
      razorpayPaymentId,
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: txResult.isTopUp
      ? AuditAction.TOPUP_PURCHASED
      : AuditAction.ADDON_PURCHASED,
    module: AuditModule.BILLING,
    targetId: txResult.updatedPayment.addOnId,
    targetRef: txResult.addOnName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      entitlementKey: txResult.entitlementKey,
      quantity: txResult.quantity,
      unitsGranted: txResult.amountPerUnit * txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      expiresAt: txResult.tenantAddOnRecord?.expiresAt || null,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: txResult.isTopUp ? "Credit Top-Up Purchased" : "Add-On Purchased",
    message: `${
      txResult.tenant.businessName || txResult.tenant.email
    } purchased ${txResult.addOnName} (x${txResult.quantity}) — ₹${
      txResult.invoice.amount
    }.`,
    tenantId,
    metadata: {
      purchaseType: txResult.isTopUp ? "TOPUP" : "ADDON",
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
    },
  });
```

**REPLACE WITH:**
```javascript
function extractAddOnUnits(addOn) {
  const raw = addOn?.entitlementValue ?? addOn?.amountPerUnit;
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (typeof raw === "string" && raw.trim() !== "" && !Number.isNaN(Number(raw))) {
    return Number(raw);
  }
  if (raw && typeof raw === "object") {
    return Number(raw.amount ?? raw.value ?? 1);
  }
  return 1;
}

async function generateAndEmailAddOnInvoiceBestEffort(
  invoice,
  tenant,
  gstSettings,
) {
  try {
    const tenantForPdf = {
      ...tenant,
      businessName: tenant?.tenantName || tenant?.businessName || tenant?.email,
    };
    const { filePath, fileUrl, url } = await generateInvoicePDF(
      invoice,
      tenantForPdf,
      gstSettings,
    );

    if (tenant?.email) {
      const gstPercent = Number(invoice.gstPercent ?? 0);
      const gstAmount = Number(invoice.gstAmount ?? 0);
      await sendInvoiceEmail(tenant.email, {
        businessName: tenant.tenantName || tenant.email,
        invoiceNumber: invoice.invoiceNumber,
        planName: invoice.planName || "SudoReply Add-On",
        billingType: invoice.billingCycle,
        baseAmount: Number(invoice.baseAmount ?? invoice.amount ?? 0),
        taxRate: gstPercent,
        taxAmount: gstAmount,
        gstPercent,
        gstAmount,
        gstType: gstSettings?.gstType || null,
        gstNumber: gstSettings?.gstNumber || null,
        sacCode: gstSettings?.sacCode || null,
        totalAmount: Number(invoice.amount ?? 0),
        paidAt: invoice.createdAt,
        periodStart: invoice.billingPeriodStart,
        periodEnd: invoice.billingPeriodEnd,
        invoiceUrl: fileUrl || url || invoice.pdfUrl,
        pdfPath: filePath,
      });
    }
  } catch (err) {
    logger.error("Non-fatal add-on invoice PDF/email error", {
      invoiceId: invoice?.id,
      invoiceNumber: invoice?.invoiceNumber,
      tenantId: tenant?.id,
      error: err?.message,
    });
  }
}

function formatAddOnWithTax(addOn, gstRef) {
  const base = Number(addOn.price || 0);
  const taxRate = gstRef.gstRegistered ? Number(gstRef.taxRate || 0) : 0;
  const taxAmount = gstRef.gstRegistered
    ? Math.round(base * (taxRate / 100) * 100) / 100
    : 0;
  const totalAmount = Math.round((base + taxAmount) * 100) / 100;
  const entitlementDef = ENTITLEMENT_MAP[addOn.entitlementKey] || null;
  const amountPerUnit = extractAddOnUnits(addOn);

  return {
    id: addOn.id,
    name: addOn.name,
    key: addOn.key,
    slug: addOn.key,
    description: addOn.description,
    type: addOn.type,
    entitlementKey: addOn.entitlementKey,
    entitlementLabel: entitlementDef?.label || addOn.entitlementKey,
    entitlementCategory: entitlementDef?.category || null,
    entitlementUnit: entitlementDef?.unit || null,
    entitlementValue: addOn.entitlementValue,
    amountPerUnit,
    price: base,
    billingCycle: addOn.billingCycle,
    sortOrder: addOn.sortOrder,
    pricing: {
      baseAmount: base,
      taxRate,
      taxAmount,
      totalAmount,
      currency: gstRef.currency || "INR",
      taxLabel: gstRef.taxLabel || "GST",
      gstRegistered: Boolean(gstRef.gstRegistered),
    },
  };
}

function formatTenantAddOnRow(row, now = new Date()) {
  const isExpiredByDate = Boolean(
    row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime(),
  );
  const isEffective =
    ["active", "cancel_at_period_end"].includes(row.status) && !isExpiredByDate;
  const amountPerUnit = row.addOn ? extractAddOnUnits(row.addOn) : 0;

  return {
    id: row.id,
    tenantId: row.tenantId,
    addOnId: row.addOnId,
    quantity: row.quantity,
    status: row.status,
    source: row.source,
    razorpaySubscriptionId: row.razorpaySubscriptionId,
    autopayEnabled: Boolean(
      row.razorpaySubscriptionId && row.status === "active",
    ),
    startsAt: row.startsAt,
    expiresAt: row.expiresAt,
    cancelledAt: null,
    isEffective,
    totalEntitlementGrant: amountPerUnit * Number(row.quantity || 1),
    addOn: row.addOn
      ? {
          id: row.addOn.id,
          name: row.addOn.name,
          key: row.addOn.key,
          slug: row.addOn.key,
          description: row.addOn.description,
          type: row.addOn.type,
          entitlementKey: row.addOn.entitlementKey,
          entitlementValue: row.addOn.entitlementValue,
          amountPerUnit,
          price: row.addOn.price,
          billingCycle: row.addOn.billingCycle,
        }
      : null,
  };
}

/**
 * GET /tenant/billing/addons
 * Lists the active PlanAddOn catalog, the tenant's purchased/granted TenantAddOn rows,
 * and the tenant's TenantCreditPool balances.
 */
export async function listTenantAddOnsService(tenantId) {
  const now = new Date();

  const [catalog, tenantAddOns, creditPools, sub, gstRef] = await Promise.all([
    prisma.planAddOn.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { price: "asc" }],
    }),
    prisma.tenantAddOn.findMany({
      where: { tenantId },
      include: { addOn: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tenantCreditPool.findMany({
      where: { tenantId },
      orderBy: { key: "asc" },
    }),
    prisma.tenantSubscription.findUnique({
      where: { tenantId },
    }),
    calculateGST(100),
  ]);

  const formattedRows = tenantAddOns.map((r) => formatTenantAddOnRow(r, now));

  return {
    canPurchase: isBaseSubscriptionOperational(sub, now),
    catalog: catalog.map((a) => formatAddOnWithTax(a, gstRef)),
    activeAddOns: formattedRows.filter((r) => r.isEffective),
    allTenantAddOns: formattedRows,
    creditPools: creditPools.map((cp) => {
      const granted = Number(cp.granted || 0);
      const consumed = Number(cp.consumed || 0);
      const balance = Math.max(0, granted - consumed);
      return {
        id: cp.id,
        key: cp.key,
        entitlementKey: cp.key,
        entitlementLabel: ENTITLEMENT_MAP[cp.key]?.label || cp.key,
        granted,
        consumed,
        balance,
        totalPurchased: granted,
        totalUsed: consumed,
        updatedAt: cp.updatedAt,
      };
    }),
    tax: {
      taxRate: gstRef.gstRegistered ? gstRef.taxRate : 0,
      taxLabel: gstRef.taxLabel,
      gstRegistered: gstRef.gstRegistered,
      currency: gstRef.currency,
    },
  };
}

/**
 * POST /tenant/billing/addons/create-order
 * Creates a one-time Razorpay Order for either a ONE_TIME_TOPUP or a single cycle
 * of a RECURRING add-on.
 */
export async function createAddOnOrderService(
  tenantId,
  { addOnId, quantity = 1 },
) {
  const now = new Date();

  const [tenant, addOn] = await Promise.all([
    prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    }),
    prisma.planAddOn.findUnique({
      where: { id: addOnId },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  assertBaseSubscriptionOperational(tenant.subscription, now);

  if (!addOn || !addOn.isActive) {
    throw new HttpError(
      404,
      "Add-on not found or is no longer available for purchase.",
      "ADDON_NOT_AVAILABLE",
    );
  }

  const unitPrice = Number(addOn.price || 0);
  if (unitPrice <= 0) {
    throw new HttpError(
      400,
      "Cannot create a payment order for a zero-price add-on.",
      "INVALID_ADDON_PRICE",
    );
  }

  const baseAmount = Math.round(unitPrice * quantity * 100) / 100;
  const gst = await calculateGST(baseAmount);
  const amountInPaise = Math.round(gst.totalAmount * 100);

  const purchaseType = addOn.type === "ONE_TIME_TOPUP" ? "TOPUP" : "ADDON";
  const billingCycle =
    addOn.type === "ONE_TIME_TOPUP" ? "ONE_TIME" : addOn.billingCycle;

  const order = await razorpay.orders.create({
    amount: amountInPaise,
    currency: "INR",
    receipt: `add_${tenantId.slice(0, 8)}_${Date.now()}`,
    notes: {
      kind: "ADDON_ORDER",
      tenantId,
      addOnId: addOn.id,
      addOnName: addOn.name,
      purchaseType,
      billingCycle,
      quantity: String(quantity),
      baseAmount: String(gst.baseAmount),
      taxRate: String(gst.taxRate),
      taxAmount: String(gst.taxAmount),
      totalAmount: String(gst.totalAmount),
    },
  });

  await prisma.payment.create({
    data: {
      tenantId,
      addOnId: addOn.id,
      planName: addOn.name,
      billingType: billingCycle,
      purchaseType,
      razorpayOrderId: order.id,
      baseAmount: gst.baseAmount,
      gstPercent: gst.taxRate,
      gstAmount: gst.taxAmount,
      totalAmount: gst.totalAmount,
      currency: "INR",
      status: "PENDING",
      offlineReference: `QTY:${quantity}`,
    },
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    key: process.env.RAZORPAY_KEY_ID,
    addOnId: addOn.id,
    addOnName: addOn.name,
    addOnType: addOn.type,
    purchaseType,
    billingCycle,
    quantity,
    entitlementKey: addOn.entitlementKey,
    totalUnitsGranted: extractAddOnUnits(addOn) * quantity,
    baseAmount: gst.baseAmount,
    taxRate: gst.taxRate,
    taxAmount: gst.taxAmount,
    totalAmount: gst.totalAmount,
    taxLabel: gst.taxLabel,
    gstRegistered: gst.gstRegistered,
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * Shared idempotent order-fulfillment helper for standalone ADDON / TOPUP orders.
 * Used by both POST /tenant/billing/addons/verify-order and the Razorpay webhook.
 */
export async function fulfillAddOnOrderByOrderId({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMethod = null,
  expectedTenantId = null,
  meta = {},
}) {
  const existingPayments = await prisma.payment.findMany({
    where: { razorpayOrderId },
    orderBy: { createdAt: "asc" },
  });

  // If this order contains a PLAN payment row, it is a bundled plan order (handled by fulfillPlanOrderByOrderId).
  if (
    existingPayments.length === 0 ||
    existingPayments.some((p) => p.purchaseType === "PLAN")
  ) {
    return { handled: false };
  }

  const targetPaymentPreview = existingPayments[0];
  if (expectedTenantId && targetPaymentPreview.tenantId !== expectedTenantId) {
    throw new HttpError(
      403,
      "This payment order does not belong to your account.",
      "ORDER_TENANT_MISMATCH",
    );
  }

  let resolvedPaymentMethod = paymentMethod;
  if (!resolvedPaymentMethod && razorpayPaymentId) {
    try {
      const rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);
      resolvedPaymentMethod = rzpPayment?.method || null;
    } catch (err) {
      logger.warn("Could not fetch add-on payment method from Razorpay", {
        razorpayPaymentId,
        error: err?.message,
      });
    }
  }

  const now = new Date();
  const tenantId = targetPaymentPreview.tenantId;

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "payments" WHERE "id" = ${targetPaymentPreview.id} FOR UPDATE`,
    );

    const payment = await tx.payment.findUnique({
      where: { id: targetPaymentPreview.id },
    });

    if (payment.status === "SUCCESS") {
      const existingInvoice = await tx.invoice.findFirst({
        where: { paymentId: payment.id },
      });
      return {
        alreadyProcessed: true,
        payment,
        invoice: existingInvoice,
      };
    }

    const [tenant, addOn] = await Promise.all([
      tx.tenant.findUnique({ where: { id: tenantId } }),
      payment.addOnId
        ? tx.planAddOn.findUnique({ where: { id: payment.addOnId } })
        : null,
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }

    const parsedQty = payment.offlineReference?.startsWith("QTY:")
      ? Number(payment.offlineReference.slice(4))
      : Math.round(Number(payment.baseAmount || 0) / Number(addOn?.price || 1));
    const quantity = Math.max(1, Number.isFinite(parsedQty) ? parsedQty : 1);
    const entitlementKey = addOn?.entitlementKey;
    const amountPerUnit = extractAddOnUnits(addOn);
    const addOnName = addOn?.name || payment.planName || "Plan Add-On";

    const invoiceNumber = generateInvoiceNumber();
    const invoiceUrl = `/uploads/invoices/${invoiceNumber}.pdf`;

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        razorpayPaymentId,
        razorpaySignature,
        status: "SUCCESS",
        paymentMethod: resolvedPaymentMethod,
        paidAt: now,
        invoiceUrl,
      },
    });

    let updatedPool = null;
    let tenantAddOnRecord = null;
    let periodEnd = null;
    const isTopUp =
      payment.purchaseType === "TOPUP" || addOn?.type === "ONE_TIME_TOPUP";

    if (isTopUp) {
      const totalCredits = amountPerUnit * quantity;
      if (!entitlementKey || totalCredits <= 0) {
        throw new HttpError(
          400,
          "Invalid credit top-up configuration.",
          "INVALID_TOPUP_CONFIG",
        );
      }
      updatedPool = await grantCredits(
        tenantId,
        entitlementKey,
        totalCredits,
        tx,
      );
    } else {
      const cycle = addOn?.billingCycle || payment.billingType || "MONTHLY";

      const existingManualAddOn = await tx.tenantAddOn.findFirst({
        where: {
          tenantId,
          addOnId: addOn?.id || payment.addOnId,
          razorpaySubscriptionId: null,
          quantity,
          status: { in: ["active", "cancel_at_period_end"] },
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
      });

      if (existingManualAddOn) {
        periodEnd = addCycleDuration(
          new Date(existingManualAddOn.expiresAt),
          cycle,
        );
        tenantAddOnRecord = await tx.tenantAddOn.update({
          where: { id: existingManualAddOn.id },
          data: {
            status: "active",
            expiresAt: periodEnd,
          },
          include: { addOn: true },
        });
      } else {
        periodEnd = addCycleDuration(now, cycle);
        tenantAddOnRecord = await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOn?.id || payment.addOnId,
            quantity,
            status: "active",
            source: "PURCHASE",
            startsAt: now,
            expiresAt: periodEnd,
          },
          include: { addOn: true },
        });
      }
    }

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: updatedPayment.id,
        addOnId: addOn?.id || payment.addOnId,
        planName: addOnName,
        billingCycle: isTopUp
          ? "ONE_TIME"
          : addOn?.billingCycle || payment.billingType || "MONTHLY",
        purchaseType: isTopUp ? "TOPUP" : "ADDON",
        baseAmount: updatedPayment.baseAmount,
        gstEnabled: Number(updatedPayment.gstPercent || 0) > 0,
        gstPercent: updatedPayment.gstPercent,
        gstAmount: updatedPayment.gstAmount,
        amount: updatedPayment.totalAmount,
        currency: updatedPayment.currency || "INR",
        status: "paid",
        billingPeriodStart: now,
        billingPeriodEnd: periodEnd || now,
        pdfUrl: invoiceUrl,
      },
    });

    return {
      alreadyProcessed: false,
      tenant,
      addOn,
      addOnName,
      entitlementKey,
      amountPerUnit,
      quantity,
      isTopUp,
      updatedPayment,
      invoice,
      updatedPool,
      tenantAddOnRecord,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      handled: true,
      alreadyProcessed: true,
      invoice: txResult.invoice,
    };
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailAddOnInvoiceBestEffort(
    txResult.invoice,
    txResult.tenant,
    gstSettings,
  );

  const actorName =
    meta.actorName || txResult.tenant.tenantName || txResult.tenant.email;

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.updatedPayment.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      purchaseType: txResult.isTopUp ? "TOPUP" : "ADDON",
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpayOrderId,
      razorpayPaymentId,
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: meta.actorType || "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: txResult.isTopUp
      ? AuditAction.TOPUP_PURCHASED
      : AuditAction.ADDON_PURCHASED,
    module: AuditModule.BILLING,
    targetId: txResult.updatedPayment.addOnId,
    targetRef: txResult.addOnName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      entitlementKey: txResult.entitlementKey,
      quantity: txResult.quantity,
      unitsGranted: txResult.amountPerUnit * txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      expiresAt: txResult.tenantAddOnRecord?.expiresAt || null,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: txResult.isTopUp ? "Credit Top-Up Purchased" : "Add-On Purchased",
    message: `${
      txResult.tenant.tenantName || txResult.tenant.email
    } purchased ${txResult.addOnName} (x${txResult.quantity}) — ₹${
      txResult.invoice.amount
    }.`,
    tenantId,
    metadata: {
      purchaseType: txResult.isTopUp ? "TOPUP" : "ADDON",
      addOnId: txResult.updatedPayment.addOnId,
      addOnName: txResult.addOnName,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
    },
  });
```

---

#### Block 2 of 2 — `createAddOnSubscriptionService`, `verifyAddOnSubscriptionService`, and `cancelTenantAddOnService`

**FIND:**
```javascript
  return {
    subscriptionId: rzpSubscription.id,
    key: process.env.RAZORPAY_KEY_ID,
    addOnId: addOn.id,
    addOnName: addOn.name,
    billingCycle: addOn.billingCycle,
    quantity,
    entitlementKey: addOn.entitlementKey,
    totalUnitsGranted: Number(addOn.amountPerUnit || 0) * quantity,
    baseAmount: gst.baseAmount,
    taxRate: gst.taxRate,
    taxAmount: gst.taxAmount,
    totalAmount: gst.totalAmount,
    taxLabel: gst.taxLabel,
    gstRegistered: gst.gstRegistered,
    currency: "INR",
    prefill: {
      name: tenant.businessName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * POST /tenant/billing/addons/verify-subscription
 * Verifies a recurring add-on Razorpay subscription signature and activates TenantAddOn.
 */
export async function verifyAddOnSubscriptionService(
  tenantId,
  {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_signature,
    addOnId,
    quantity = 1,
  },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_payment_id}|${razorpay_subscription_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    await logTenantAudit({
      tenantId,
      actorType: "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || null,
      action: AuditAction.PAYMENT_FAILED,
      module: AuditModule.BILLING,
      targetRef: razorpay_subscription_id,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        reason: "Add-on subscription signature verification failed",
        razorpaySubscriptionId: razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
      },
    });

    throw new HttpError(
      400,
      "Add-on subscription verification failed — invalid signature.",
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  let paymentMethod = "autopay";
  try {
    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    paymentMethod = rzpPayment?.method || "autopay";
  } catch (err) {
    logger.warn("Could not fetch add-on subscription payment method", {
      razorpayPaymentId: razorpay_payment_id,
      error: err?.message,
    });
  }

  const now = new Date();

  const txResult = await prisma.$transaction(async (tx) => {
    const existingPayment = await tx.payment.findUnique({
      where: { razorpayPaymentId: razorpay_payment_id },
    });

    if (existingPayment && existingPayment.status === "SUCCESS") {
      const [existingTenantAddOn, existingInvoice] = await Promise.all([
        tx.tenantAddOn.findUnique({
          where: { razorpaySubscriptionId: razorpay_subscription_id },
          include: { addOn: true },
        }),
        tx.invoice.findFirst({
          where: { paymentId: existingPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        tenantAddOnRecord: existingTenantAddOn,
        invoice: existingInvoice,
      };
    }

    const [tenant, addOn] = await Promise.all([
      tx.tenant.findUnique({ where: { id: tenantId } }),
      tx.planAddOn.findUnique({ where: { id: addOnId } }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }
    if (!addOn || addOn.type !== "RECURRING") {
      throw new HttpError(
        404,
        "Recurring add-on not found.",
        "ADDON_NOT_FOUND",
      );
    }

    const lineBaseAmount =
      Math.round(Number(addOn.price || 0) * quantity * 100) / 100;
    const gst = await calculateGST(lineBaseAmount);
    const expiresAt = addCycleDuration(now, addOn.billingCycle);

    const invoiceNumber = await generateInvoiceNumber(tx);
    const invoiceUrl = `/invoices/${invoiceNumber}.pdf`;

    const paymentRecord = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            razorpaySignature: razorpay_signature,
            status: "SUCCESS",
            paymentMethod,
            invoiceNumber,
            invoiceUrl,
          },
        })
      : await tx.payment.create({
          data: {
            tenantId,
            addOnId: addOn.id,
            purchaseType: "ADDON",
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            baseAmount: gst.baseAmount,
            taxRate: gst.taxRate,
            taxAmount: gst.taxAmount,
            amount: gst.totalAmount,
            currency: "INR",
            status: "SUCCESS",
            paymentMethod,
            billingCycle: addOn.billingCycle,
            invoiceNumber,
            invoiceUrl,
            notes: razorpay_subscription_id,
            metadata: {
              addOnName: addOn.name,
              addOnSlug: addOn.slug,
              entitlementKey: addOn.entitlementKey,
              amountPerUnit: addOn.amountPerUnit,
              quantity,
              razorpaySubscriptionId: razorpay_subscription_id,
            },
          },
        });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: paymentRecord.id,
        planSlug: addOn.slug,
        planName: addOn.name,
        billingCycle: addOn.billingCycle,
        purchaseType: "ADDON",
        baseAmount: gst.baseAmount,
        taxRate: gst.taxRate,
        taxAmount: gst.taxAmount,
        amount: gst.totalAmount,
        currency: "INR",
        status: "paid",
        paidAt: now,
        billingPeriodStart: now,
        billingPeriodEnd: expiresAt,
        invoiceUrl,
      },
    });

    const tenantAddOnRecord = await tx.tenantAddOn.upsert({
      where: { razorpaySubscriptionId: razorpay_subscription_id },
      update: {
        quantity,
        status: "active",
        cancelledAt: null,
        expiresAt,
      },
      create: {
        tenantId,
        addOnId: addOn.id,
        quantity,
        status: "active",
        source: "PURCHASE",
        razorpaySubscriptionId: razorpay_subscription_id,
        startsAt: now,
        expiresAt,
      },
      include: { addOn: true },
    });

    return {
      alreadyProcessed: false,
      tenant,
      addOn,
      quantity,
      paymentRecord,
      invoice,
      tenantAddOnRecord,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      alreadyProcessed: true,
      tenantAddOn: txResult.tenantAddOnRecord
        ? formatTenantAddOnRow(txResult.tenantAddOnRecord, now)
        : null,
      invoice: txResult.invoice,
    };
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailAddOnInvoiceBestEffort(
    txResult.invoice,
    txResult.tenant,
    gstSettings,
  );

  const actorName =
    meta.actorName || txResult.tenant.businessName || txResult.tenant.email;

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.paymentRecord.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      purchaseType: "ADDON",
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
      razorpayPaymentId: razorpay_payment_id,
      autopay: true,
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.ADDON_PURCHASED,
    module: AuditModule.BILLING,
    targetId: txResult.addOn.id,
    targetRef: txResult.addOn.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      tenantAddOnId: txResult.tenantAddOnRecord.id,
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      entitlementKey: txResult.addOn.entitlementKey,
      quantity: txResult.quantity,
      unitsGranted:
        Number(txResult.addOn.amountPerUnit || 0) * txResult.quantity,
      billingCycle: txResult.addOn.billingCycle,
      razorpaySubscriptionId: razorpay_subscription_id,
      expiresAt: txResult.tenantAddOnRecord.expiresAt,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: "Recurring Add-On Activated",
    message: `${
      txResult.tenant.businessName || txResult.tenant.email
    } activated ${txResult.addOn.name} (x${txResult.quantity}, ${
      txResult.addOn.billingCycle
    } Autopay) — ₹${txResult.invoice.amount}.`,
    tenantId,
    metadata: {
      tenantAddOnId: txResult.tenantAddOnRecord.id,
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
    },
  });

  return {
    alreadyProcessed: false,
    tenantAddOn: formatTenantAddOnRow(txResult.tenantAddOnRecord, now),
    invoice: txResult.invoice,
  };
}

/**
 * POST /tenant/billing/addons/:tenantAddOnId/cancel
 * Cancels a recurring add-on at the end of its current period.
 * Status becomes "cancel_at_period_end" and entitlement stays active until expiresAt.
 */
export async function cancelTenantAddOnService(
  tenantId,
  tenantAddOnId,
  { reason } = {},
  meta = {},
) {
  const now = new Date();

  const [tenant, tenantAddOn] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.tenantAddOn.findFirst({
      where: { id: tenantAddOnId, tenantId },
      include: { addOn: true },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  if (!tenantAddOn) {
    throw new HttpError(404, "Purchased add-on not found.", "ADDON_NOT_FOUND");
  }

  if (tenantAddOn.status !== "active") {
    throw new HttpError(
      409,
      `This add-on cannot be cancelled because its current status is "${tenantAddOn.status}".`,
      "ADDON_ALREADY_CANCELLED",
    );
  }

  if (tenantAddOn.razorpaySubscriptionId) {
    const cancelRes = await cancelRazorpaySubscriptionBestEffort(
      tenantAddOn.razorpaySubscriptionId,
      { atCycleEnd: true },
    );
    if (cancelRes.error) {
      await cancelRazorpaySubscriptionBestEffort(
        tenantAddOn.razorpaySubscriptionId,
        { atCycleEnd: false },
      );
    }
  }

  const isAlreadyPastExpiry = Boolean(
    tenantAddOn.expiresAt &&
    new Date(tenantAddOn.expiresAt).getTime() <= now.getTime(),
  );

  const nextStatus = isAlreadyPastExpiry
    ? "expired"
    : tenantAddOn.expiresAt
      ? "cancel_at_period_end"
      : "cancelled";

  const updated = await prisma.tenantAddOn.update({
    where: { id: tenantAddOn.id },
    data: {
      status: nextStatus,
      cancelledAt: now,
    },
    include: { addOn: true },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.businessName || tenant.email,
    action: AuditAction.ADDON_CANCELLED,
    module: AuditModule.BILLING,
    targetId: updated.id,
    targetRef: updated.addOn?.name || updated.addOnId,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      tenantAddOnId: updated.id,
      addOnId: updated.addOnId,
      addOnName: updated.addOn?.name || null,
      quantity: updated.quantity,
      status: updated.status,
      effectiveUntil: updated.expiresAt,
      reason: reason || null,
    },
  });

  await createSuperAdminNotification({
    type: "subscription_cancelled",
    title: "Add-On Cancelled",
    message: `${tenant.businessName || tenant.email} cancelled add-on "${
      updated.addOn?.name || updated.addOnId
    }" (active until ${
      updated.expiresAt
        ? new Date(updated.expiresAt).toLocaleDateString("en-IN")
        : "immediately"
    }).`,
    tenantId,
    metadata: {
      tenantAddOnId: updated.id,
      addOnId: updated.addOnId,
      addOnName: updated.addOn?.name || null,
      expiresAt: updated.expiresAt,
      reason: reason || null,
    },
  });

  return {
    tenantAddOn: formatTenantAddOnRow(updated, now),
  };
}
```

**REPLACE WITH:**
```javascript
  return {
    subscriptionId: rzpSubscription.id,
    key: process.env.RAZORPAY_KEY_ID,
    addOnId: addOn.id,
    addOnName: addOn.name,
    billingCycle: addOn.billingCycle,
    quantity,
    entitlementKey: addOn.entitlementKey,
    totalUnitsGranted: extractAddOnUnits(addOn) * quantity,
    baseAmount: gst.baseAmount,
    taxRate: gst.taxRate,
    taxAmount: gst.taxAmount,
    totalAmount: gst.totalAmount,
    taxLabel: gst.taxLabel,
    gstRegistered: gst.gstRegistered,
    currency: "INR",
    prefill: {
      name: tenant.tenantName,
      email: tenant.email,
      contact: tenant.phone || "",
    },
  };
}

/**
 * POST /tenant/billing/addons/verify-subscription
 * Verifies a recurring add-on Razorpay subscription signature and activates TenantAddOn.
 */
export async function verifyAddOnSubscriptionService(
  tenantId,
  {
    razorpay_payment_id,
    razorpay_subscription_id,
    razorpay_signature,
    addOnId,
    quantity = 1,
  },
  meta = {},
) {
  const isValid = verifyRazorpayHmac(
    `${razorpay_payment_id}|${razorpay_subscription_id}`,
    razorpay_signature,
  );

  if (!isValid) {
    await logTenantAudit({
      tenantId,
      actorType: "TENANT",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || null,
      action: AuditAction.PAYMENT_FAILED,
      module: AuditModule.BILLING,
      targetRef: razorpay_subscription_id,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        reason: "Add-on subscription signature verification failed",
        razorpaySubscriptionId: razorpay_subscription_id,
        razorpayPaymentId: razorpay_payment_id,
      },
    });

    throw new HttpError(
      400,
      "Add-on subscription verification failed — invalid signature.",
      "INVALID_PAYMENT_SIGNATURE",
    );
  }

  let paymentMethod = "autopay";
  try {
    const rzpPayment = await razorpay.payments.fetch(razorpay_payment_id);
    paymentMethod = rzpPayment?.method || "autopay";
  } catch (err) {
    logger.warn("Could not fetch add-on subscription payment method", {
      razorpayPaymentId: razorpay_payment_id,
      error: err?.message,
    });
  }

  const now = new Date();

  const txResult = await prisma.$transaction(async (tx) => {
    const existingPayment = await tx.payment.findUnique({
      where: { razorpayPaymentId: razorpay_payment_id },
    });

    if (existingPayment && existingPayment.status === "SUCCESS") {
      const [existingTenantAddOn, existingInvoice] = await Promise.all([
        tx.tenantAddOn.findUnique({
          where: { razorpaySubscriptionId: razorpay_subscription_id },
          include: { addOn: true },
        }),
        tx.invoice.findFirst({
          where: { paymentId: existingPayment.id },
        }),
      ]);

      return {
        alreadyProcessed: true,
        tenantAddOnRecord: existingTenantAddOn,
        invoice: existingInvoice,
      };
    }

    const [tenant, addOn] = await Promise.all([
      tx.tenant.findUnique({ where: { id: tenantId } }),
      tx.planAddOn.findUnique({ where: { id: addOnId } }),
    ]);

    if (!tenant) {
      throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
    }
    if (!addOn || addOn.type !== "RECURRING") {
      throw new HttpError(
        404,
        "Recurring add-on not found.",
        "ADDON_NOT_FOUND",
      );
    }

    const lineBaseAmount =
      Math.round(Number(addOn.price || 0) * quantity * 100) / 100;
    const gst = await calculateGST(lineBaseAmount);
    const expiresAt = addCycleDuration(now, addOn.billingCycle);

    const invoiceNumber = generateInvoiceNumber();
    const invoiceUrl = `/uploads/invoices/${invoiceNumber}.pdf`;

    const paymentRecord = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            razorpaySignature: razorpay_signature,
            status: "SUCCESS",
            paymentMethod,
            paidAt: now,
            invoiceUrl,
          },
        })
      : await tx.payment.create({
          data: {
            tenantId,
            addOnId: addOn.id,
            planName: addOn.name,
            billingType: addOn.billingCycle,
            purchaseType: "ADDON",
            razorpayPaymentId: razorpay_payment_id,
            razorpaySignature: razorpay_signature,
            baseAmount: gst.baseAmount,
            gstPercent: gst.taxRate,
            gstAmount: gst.taxAmount,
            totalAmount: gst.totalAmount,
            currency: "INR",
            status: "SUCCESS",
            paymentMethod,
            paidAt: now,
            invoiceUrl,
            offlineReference: razorpay_subscription_id,
          },
        });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        paymentId: paymentRecord.id,
        addOnId: addOn.id,
        planName: addOn.name,
        billingCycle: addOn.billingCycle,
        purchaseType: "ADDON",
        baseAmount: gst.baseAmount,
        gstEnabled: Number(gst.taxRate || 0) > 0,
        gstPercent: gst.taxRate,
        gstAmount: gst.taxAmount,
        amount: gst.totalAmount,
        currency: "INR",
        status: "paid",
        billingPeriodStart: now,
        billingPeriodEnd: expiresAt,
        pdfUrl: invoiceUrl,
      },
    });

    const tenantAddOnRecord = await tx.tenantAddOn.upsert({
      where: { razorpaySubscriptionId: razorpay_subscription_id },
      update: {
        quantity,
        status: "active",
        expiresAt,
      },
      create: {
        tenantId,
        addOnId: addOn.id,
        quantity,
        status: "active",
        source: "PURCHASE",
        razorpaySubscriptionId: razorpay_subscription_id,
        startsAt: now,
        expiresAt,
      },
      include: { addOn: true },
    });

    return {
      alreadyProcessed: false,
      tenant,
      addOn,
      quantity,
      paymentRecord,
      invoice,
      tenantAddOnRecord,
    };
  });

  if (txResult.alreadyProcessed) {
    return {
      alreadyProcessed: true,
      tenantAddOn: txResult.tenantAddOnRecord
        ? formatTenantAddOnRow(txResult.tenantAddOnRecord, now)
        : null,
      invoice: txResult.invoice,
    };
  }

  const gstSettings = await getGSTSettings();
  await generateAndEmailAddOnInvoiceBestEffort(
    txResult.invoice,
    txResult.tenant,
    gstSettings,
  );

  const actorName =
    meta.actorName || txResult.tenant.tenantName || txResult.tenant.email;

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.PAYMENT_SUCCESS,
    module: AuditModule.BILLING,
    targetId: txResult.paymentRecord.id,
    targetRef: txResult.invoice.invoiceNumber,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      purchaseType: "ADDON",
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
      razorpayPaymentId: razorpay_payment_id,
      autopay: true,
    },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName,
    action: AuditAction.ADDON_PURCHASED,
    module: AuditModule.BILLING,
    targetId: txResult.addOn.id,
    targetRef: txResult.addOn.name,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      tenantAddOnId: txResult.tenantAddOnRecord.id,
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      entitlementKey: txResult.addOn.entitlementKey,
      quantity: txResult.quantity,
      unitsGranted: extractAddOnUnits(txResult.addOn) * txResult.quantity,
      billingCycle: txResult.addOn.billingCycle,
      razorpaySubscriptionId: razorpay_subscription_id,
      expiresAt: txResult.tenantAddOnRecord.expiresAt,
    },
  });

  await createSuperAdminNotification({
    type: "payment_received",
    title: "Recurring Add-On Activated",
    message: `${
      txResult.tenant.tenantName || txResult.tenant.email
    } activated ${txResult.addOn.name} (x${txResult.quantity}, ${
      txResult.addOn.billingCycle
    } Autopay) — ₹${txResult.invoice.amount}.`,
    tenantId,
    metadata: {
      tenantAddOnId: txResult.tenantAddOnRecord.id,
      addOnId: txResult.addOn.id,
      addOnName: txResult.addOn.name,
      quantity: txResult.quantity,
      amount: txResult.invoice.amount,
      invoiceNumber: txResult.invoice.invoiceNumber,
      razorpaySubscriptionId: razorpay_subscription_id,
    },
  });

  return {
    alreadyProcessed: false,
    tenantAddOn: formatTenantAddOnRow(txResult.tenantAddOnRecord, now),
    invoice: txResult.invoice,
  };
}

/**
 * POST /tenant/billing/addons/:tenantAddOnId/cancel
 * Cancels a recurring add-on at the end of its current period.
 * Status becomes "cancel_at_period_end" and entitlement stays active until expiresAt.
 */
export async function cancelTenantAddOnService(
  tenantId,
  tenantAddOnId,
  { reason } = {},
  meta = {},
) {
  const now = new Date();

  const [tenant, tenantAddOn] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.tenantAddOn.findFirst({
      where: { id: tenantAddOnId, tenantId },
      include: { addOn: true },
    }),
  ]);

  if (!tenant) {
    throw new HttpError(404, "Tenant not found.", "TENANT_NOT_FOUND");
  }

  if (!tenantAddOn) {
    throw new HttpError(404, "Purchased add-on not found.", "ADDON_NOT_FOUND");
  }

  if (tenantAddOn.status !== "active") {
    throw new HttpError(
      409,
      `This add-on cannot be cancelled because its current status is "${tenantAddOn.status}".`,
      "ADDON_ALREADY_CANCELLED",
    );
  }

  if (tenantAddOn.razorpaySubscriptionId) {
    const cancelRes = await cancelRazorpaySubscriptionBestEffort(
      tenantAddOn.razorpaySubscriptionId,
      { atCycleEnd: true },
    );
    if (cancelRes.error) {
      await cancelRazorpaySubscriptionBestEffort(
        tenantAddOn.razorpaySubscriptionId,
        { atCycleEnd: false },
      );
    }
  }

  const isAlreadyPastExpiry = Boolean(
    tenantAddOn.expiresAt &&
    new Date(tenantAddOn.expiresAt).getTime() <= now.getTime(),
  );

  const nextStatus = isAlreadyPastExpiry
    ? "expired"
    : tenantAddOn.expiresAt
      ? "cancel_at_period_end"
      : "cancelled";

  const updated = await prisma.tenantAddOn.update({
    where: { id: tenantAddOn.id },
    data: {
      status: nextStatus,
    },
    include: { addOn: true },
  });

  await logTenantAudit({
    tenantId,
    actorType: "TENANT",
    actorId: meta.actorId || tenantId,
    actorName: meta.actorName || tenant.tenantName || tenant.email,
    action: AuditAction.ADDON_CANCELLED,
    module: AuditModule.BILLING,
    targetId: updated.id,
    targetRef: updated.addOn?.name || updated.addOnId,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    details: {
      tenantAddOnId: updated.id,
      addOnId: updated.addOnId,
      addOnName: updated.addOn?.name || null,
      quantity: updated.quantity,
      status: updated.status,
      effectiveUntil: updated.expiresAt,
      reason: reason || null,
    },
  });

  await createSuperAdminNotification({
    type: "subscription_cancelled",
    title: "Add-On Cancelled",
    message: `${tenant.tenantName || tenant.email} cancelled add-on "${
      updated.addOn?.name || updated.addOnId
    }" (active until ${
      updated.expiresAt
        ? new Date(updated.expiresAt).toLocaleDateString("en-IN")
        : "immediately"
    }).`,
    tenantId,
    metadata: {
      tenantAddOnId: updated.id,
      addOnId: updated.addOnId,
      addOnName: updated.addOn?.name || null,
      expiresAt: updated.expiresAt,
      reason: reason || null,
    },
  });

  return {
    tenantAddOn: formatTenantAddOnRow(updated, now),
  };
}
```

---

Once you apply these two files, paste the last two files (`backend/src/modules/tenant/billing/tenant.billing.service.js` and `backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.service.js`) and we will finish **Phase A**!
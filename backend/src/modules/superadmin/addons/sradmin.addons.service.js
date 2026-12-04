// backend/src/modules/superadmin/addons/sradmin.addons.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import { logAdminAction, buildChangeSet } from "../../../lib/utils/admin.audit.js";
import { ENTITLEMENT_REGISTRY } from "../../../lib/entitlements/registry.js";
import { ADDON_STATUS } from "../../../lib/access/index.js";
import { ENTITLEMENT_CATALOGS } from "../plans/sradmin.plans.schema.js";

const MAX_INT = 2147483647;
const LIVE_MANDATE_STATES = ["PENDING", "ENABLED", "PAUSED"];
const AUDITED_FIELDS = [
  "name",
  "description",
  "billingCycle",
  "price",
  "entitlementKey",
  "entitlementValue",
  "razorpayPlanId",
];

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

/** Domain refusal: an HttpError that also carries a machine-readable code. */
const refuse = (status, code, message, details = null) => {
  const err = new HttpError(status, message, details);
  err.code = code;
  return err;
};

/** Paise to a display string for audit descriptions, e.g. 49900 -> "499.00". */
const rupees = (paise) => (paise / 100).toFixed(2);

/**
 * Semantic validation against the entitlement registry.
 * Returns the normalized { billingCycle, entitlementValue }.
 */
const normalizeAddOnRules = ({ type, billingCycle, entitlementKey, entitlementValue }) => {
  const meta = ENTITLEMENT_REGISTRY[entitlementKey];
  if (!meta) {
    throw new HttpError(400, `Unknown entitlementKey "${entitlementKey}"`);
  }

  let normalizedValue;
  switch (meta.type) {
    case "INT": {
      if (
        !Number.isInteger(entitlementValue) ||
        entitlementValue < 1 ||
        entitlementValue > MAX_INT
      ) {
        throw new HttpError(
          400,
          `entitlementValue for "${entitlementKey}" must be a whole number between 1 and ${MAX_INT} (unlimited is not sellable as an add-on)`,
        );
      }
      normalizedValue = entitlementValue;
      break;
    }
    case "BOOLEAN": {
      if (entitlementValue !== true) {
        throw new HttpError(
          400,
          `entitlementValue for "${entitlementKey}" must be true (an add-on can only enable a feature)`,
        );
      }
      normalizedValue = true;
      break;
    }
    case "STRING_ARRAY": {
      const catalog = ENTITLEMENT_CATALOGS[entitlementKey];
      if (!catalog) {
        throw new HttpError(
          500,
          `No catalog is registered for "${entitlementKey}"; update ENTITLEMENT_CATALOGS`,
        );
      }
      if (!Array.isArray(entitlementValue) || entitlementValue.length === 0) {
        throw new HttpError(
          400,
          `entitlementValue for "${entitlementKey}" must be a non-empty array`,
        );
      }
      const invalid = entitlementValue.filter((v) => !catalog.includes(v));
      if (invalid.length) {
        throw new HttpError(
          400,
          `Invalid value(s) for "${entitlementKey}": ${invalid.join(", ")}. Allowed: ${catalog.join(", ")}`,
        );
      }
      normalizedValue = [...new Set(entitlementValue)].sort();
      break;
    }
    default:
      throw new HttpError(500, `Unsupported entitlement type "${meta.type}"`);
  }

  let cycle;
  if (type === "ONE_TIME_TOPUP") {
    if (meta.type !== "INT" || meta.usage !== "METERED") {
      throw new HttpError(
        400,
        `Top-up packs can only target metered numeric entitlements (credits / quotas). "${entitlementKey}" is not one.`,
      );
    }
    if (billingCycle && billingCycle !== "ONE_TIME") {
      throw new HttpError(400, "Top-up packs must use billingCycle ONE_TIME");
    }
    cycle = "ONE_TIME";
  } else {
    if (billingCycle === "ONE_TIME") {
      throw new HttpError(400, "Recurring add-ons cannot use billingCycle ONE_TIME");
    }
    cycle = billingCycle ?? "MONTHLY";
  }

  return { billingCycle: cycle, entitlementValue: normalizedValue };
};

const emptyUsage = () => ({
  liveHolders: 0,
  activeMandates: 0,
  pendingCheckouts: 0,
  holdersEver: 0,
  paymentsEver: 0,
  invoicesEver: 0,
  intentsEver: 0,
  editLocked: false,
  hasHistory: false,
});

const countBy = async (delegate, where) => {
  const rows = await delegate.groupBy({
    by: ["addOnId"],
    where,
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.addOnId, r._count._all]));
};

/**
 * Usage and lock figures for a set of add-ons, in a fixed number of queries.
 *
 *  editLocked = liveHolders + activeMandates + pendingCheckouts > 0
 *    liveHolders      TenantAddOn ACTIVE and not past its expiry
 *    activeMandates   any TenantAddOn whose mandate is PENDING / ENABLED / PAUSED
 *    pendingCheckouts SubscriptionIntent PENDING and not yet expired
 *  hasHistory = any holder, payment, invoice or intent ever referenced the add-on
 */
export const getAddOnUsageMap = async (ids, db = prisma, now = new Date()) => {
  const usage = {};
  for (const id of ids) usage[id] = emptyUsage();
  if (!ids.length) return usage;

  const inIds = { in: ids };
  const [holders, live, mandates, pending, intents, payments, invoices] = await Promise.all([
    countBy(db.tenantAddOn, { addOnId: inIds }),
    countBy(db.tenantAddOn, {
      addOnId: inIds,
      status: ADDON_STATUS.ACTIVE,
      OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
    }),
    countBy(db.tenantAddOn, {
      addOnId: inIds,
      autopayStatus: { in: LIVE_MANDATE_STATES },
    }),
    countBy(db.subscriptionIntent, {
      addOnId: inIds,
      status: "PENDING",
      expiresAt: { gte: now },
    }),
    countBy(db.subscriptionIntent, { addOnId: inIds }),
    countBy(db.payment, { addOnId: inIds }),
    countBy(db.invoice, { addOnId: inIds }),
  ]);

  for (const id of ids) {
    const u = usage[id];
    u.holdersEver = holders.get(id) ?? 0;
    u.liveHolders = live.get(id) ?? 0;
    u.activeMandates = mandates.get(id) ?? 0;
    u.pendingCheckouts = pending.get(id) ?? 0;
    u.intentsEver = intents.get(id) ?? 0;
    u.paymentsEver = payments.get(id) ?? 0;
    u.invoicesEver = invoices.get(id) ?? 0;
    u.editLocked = u.liveHolders + u.activeMandates + u.pendingCheckouts > 0;
    u.hasHistory = u.holdersEver + u.paymentsEver + u.invoicesEver + u.intentsEver > 0;
  }
  return usage;
};

const serializeAddOn = (addOn, usage = emptyUsage()) => {
  const meta = ENTITLEMENT_REGISTRY[addOn.entitlementKey];
  const { plans, ...rest } = addOn;
  return {
    ...rest,
    linkedPlans: (plans || []).map((p) => ({
      id: p.id,
      name: p.name,
      planType: p.planType,
      status: p.status,
    })),
    entitlementLabel: meta?.label ?? addOn.entitlementKey,
    entitlementUnit: meta?.unit ?? null,
    entitlementImplemented: meta?.implemented ?? false,
    activeSubscribers: usage.liveHolders,
    totalPurchases: usage.holdersEver,
    locks: {
      editLocked: usage.editLocked,
      liveHolders: usage.liveHolders,
      activeMandates: usage.activeMandates,
      pendingCheckouts: usage.pendingCheckouts,
      canDelete: !usage.hasHistory,
    },
  };
};

const findAddOnOrThrow = async (id, db = prisma) => {
  const addOn = await db.planAddOn.findUnique({
    where: { id },
    include: { plans: { select: { id: true, name: true, planType: true, status: true } } },
  });
  if (!addOn) throw new HttpError(404, "Add-on not found");
  return addOn;
};

const auditTarget = (addOn) => ({
  targetId: addOn.id,
  targetType: "PlanAddOn",
  targetName: addOn.name,
});

// ─────────────────────────────────────────────
// Queries
// ─────────────────────────────────────────────
export const listAddOnsService = async ({ type, isActive, search } = {}) => {
  const where = {};
  if (type) where.type = type;
  if (isActive !== undefined) where.isActive = isActive;
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { key: { contains: search, mode: "insensitive" } },
    ];
  }

  const addOns = await prisma.planAddOn.findMany({
    where,
    include: { plans: { select: { id: true, name: true, planType: true, status: true } } },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
  const usage = await getAddOnUsageMap(addOns.map((a) => a.id));

  return {
    addOns: addOns.map((a) => serializeAddOn(a, usage[a.id])),
    total: addOns.length,
  };
};

export const getAddOnByIdService = async (id) => {
  const addOn = await findAddOnOrThrow(id);
  const usage = await getAddOnUsageMap([id]);
  return serializeAddOn(addOn, usage[id]);
};

// ─────────────────────────────────────────────
// Mutations
// ─────────────────────────────────────────────
export const createAddOnService = async (data, actor, meta) => {
  const rules = normalizeAddOnRules(data);

  let sortOrder = data.sortOrder;
  if (sortOrder === undefined) {
    const agg = await prisma.planAddOn.aggregate({ _max: { sortOrder: true } });
    sortOrder = (agg._max.sortOrder ?? -1) + 1;
  }

  if (data.planIds?.length) {
    const planCount = await prisma.subscriptionPlan.count({
      where: { id: { in: data.planIds } },
    });
    if (planCount !== data.planIds.length) {
      throw refuse(404, "PLAN_NOT_FOUND", "One or more plan IDs do not exist");
    }
  }

  let created;
  try {
    created = await prisma.planAddOn.create({
      data: {
        name: data.name,
        key: data.key,
        description: data.description ?? "",
        type: data.type,
        billingCycle: rules.billingCycle,
        price: data.price,
        isActive: data.isActive ?? true,
        sortOrder,
        entitlementKey: data.entitlementKey,
        entitlementValue: rules.entitlementValue,
        ...(data.planIds?.length
          ? { plans: { connect: data.planIds.map((id) => ({ id })) } }
          : {}),
      },
      include: { plans: { select: { id: true, name: true, planType: true, status: true } } },
    });
  } catch (err) {
    if (err.code === "P2002") {
      throw refuse(409, "ADDON_KEY_EXISTS", `An add-on with key "${data.key}" already exists`);
    }
    throw err;
  }

  await logAdminAction(actor, meta, {
    action: "ADDON_CREATED",
    module: "BILLING",
    description: `SuperAdmin "${actor?.name}" created add-on "${created.name}" (${created.key}), ${created.type}, ₹${rupees(created.price)}`,
    ...auditTarget(created),
    metadata: {
      key: created.key,
      type: created.type,
      billingCycle: created.billingCycle,
      pricePaise: created.price,
      entitlementKey: created.entitlementKey,
      entitlementValue: created.entitlementValue,
      isActive: created.isActive,
    },
  });

  return serializeAddOn(created);
};

export const updateAddOnService = async (id, data, actor, meta) => {
  const now = new Date();

  const outcome = await prisma.$transaction(
    async (tx) => {
      const existing = await findAddOnOrThrow(id, tx);

      const rules = normalizeAddOnRules({
        type: existing.type,
        billingCycle: data.billingCycle ?? existing.billingCycle,
        entitlementKey: data.entitlementKey ?? existing.entitlementKey,
        entitlementValue:
          data.entitlementValue !== undefined ? data.entitlementValue : existing.entitlementValue,
      });

      const keyChanged =
        data.entitlementKey !== undefined && data.entitlementKey !== existing.entitlementKey;
      const cycleChanged = rules.billingCycle !== existing.billingCycle;
      const priceChanged = data.price !== undefined && data.price !== existing.price;
      const valueChanged =
        JSON.stringify(rules.entitlementValue) !== JSON.stringify(existing.entitlementValue);

      const usage = (await getAddOnUsageMap([id], tx, now))[id];

      // Price and entitlements are frozen while anything depends on them.
      const lockedFields = [];
      if (priceChanged) lockedFields.push("price");
      if (cycleChanged) lockedFields.push("billingCycle");
      if (keyChanged) lockedFields.push("entitlementKey");
      if (valueChanged) lockedFields.push("entitlementValue");

      if (lockedFields.length > 0 && usage.editLocked) {
        throw refuse(
          409,
          "ADDON_EDIT_LOCKED",
          "This add-on has live holders, a live AutoPay mandate or a checkout in progress, so its price, billing cycle and entitlement cannot change. Create a new add-on instead and deactivate this one.",
          {
            lockedFields,
            liveHolders: usage.liveHolders,
            activeMandates: usage.activeMandates,
            pendingCheckouts: usage.pendingCheckouts,
          },
        );
      }

      const updateData = {};
      if (data.name !== undefined && data.name !== existing.name) updateData.name = data.name;
      if (data.description !== undefined && data.description !== existing.description) {
        updateData.description = data.description;
      }
      if (priceChanged) updateData.price = data.price;
      if (cycleChanged) updateData.billingCycle = rules.billingCycle;
      if (keyChanged) updateData.entitlementKey = data.entitlementKey;
      if (valueChanged) updateData.entitlementValue = rules.entitlementValue;

      if (data.planIds !== undefined) {
        if (data.planIds.length > 0) {
          const planCount = await tx.subscriptionPlan.count({
            where: { id: { in: data.planIds } },
          });
          if (planCount !== data.planIds.length) {
            throw refuse(404, "PLAN_NOT_FOUND", "One or more plan IDs do not exist");
          }
        }
        const beforePlanIds = (existing.plans || []).map((p) => p.id).sort();
        const nextPlanIds = [...new Set(data.planIds)].sort();
        if (JSON.stringify(beforePlanIds) !== JSON.stringify(nextPlanIds)) {
          updateData.plans = { set: nextPlanIds.map((pId) => ({ id: pId })) };
        }
      }

      // Safe here: the lock check above passed, so nothing references the old Razorpay plan.
      const razorpayPlanIdReset =
        (priceChanged || cycleChanged) && existing.razorpayPlanId !== null;
      if (razorpayPlanIdReset) updateData.razorpayPlanId = null;

      if (Object.keys(updateData).length === 0) {
        return {
          existing,
          updated: null,
          usage,
          entitlementChanged: false,
          razorpayPlanIdReset: false,
        };
      }

      const updated = await tx.planAddOn.update({
        where: { id },
        data: updateData,
        include: { plans: { select: { id: true, name: true, planType: true, status: true } } },
      });
      return {
        existing,
        updated,
        usage,
        entitlementChanged: valueChanged || keyChanged,
        razorpayPlanIdReset,
      };
    },
    { maxWait: 5000, timeout: 15000 },
  );

  const { existing, updated, usage } = outcome;

  if (!updated) {
    return {
      addOn: serializeAddOn(existing, usage),
      impact: {
        activeSubscribers: usage.liveHolders,
        changed: false,
        entitlementChanged: false,
        razorpayPlanIdReset: false,
      },
    };
  }

  const changes = buildChangeSet(existing, updated, AUDITED_FIELDS);
  const beforePlans = (existing.plans || []).map((p) => p.id).sort();
  const afterPlans = (updated.plans || []).map((p) => p.id).sort();
  if (JSON.stringify(beforePlans) !== JSON.stringify(afterPlans)) {
    changes.planIds = { from: beforePlans, to: afterPlans };
  }

  await logAdminAction(actor, meta, {
    action: "ADDON_UPDATED",
    module: "BILLING",
    description: `SuperAdmin "${actor?.name}" updated add-on "${updated.name}" (${updated.key})`,
    ...auditTarget(updated),
    metadata: {
      changes,
      liveHolders: usage.liveHolders,
    },
  });

  return {
    addOn: serializeAddOn(updated, usage),
    impact: {
      activeSubscribers: usage.liveHolders,
      changed: true,
      entitlementChanged: outcome.entitlementChanged,
      razorpayPlanIdReset: outcome.razorpayPlanIdReset,
    },
  };
};

// isActive is the add-on's "deprecated" switch: existing holders keep it,
// new purchases are hidden. Nothing else is touched.
export const toggleAddOnStatusService = async (id, actor, meta) => {
  const existing = await findAddOnOrThrow(id);
  const updated = await prisma.planAddOn.update({
    where: { id },
    data: { isActive: !existing.isActive },
  });
  const usage = (await getAddOnUsageMap([id]))[id];

  await logAdminAction(actor, meta, {
    action: "ADDON_STATUS_CHANGED",
    module: "BILLING",
    description: `SuperAdmin "${actor?.name}" ${updated.isActive ? "activated" : "deactivated"} add-on "${updated.name}" (${updated.key})`,
    ...auditTarget(updated),
    metadata: {
      from: existing.isActive,
      to: updated.isActive,
      liveHolders: usage.liveHolders,
    },
  });

  return {
    addOn: serializeAddOn(updated, usage),
    impact: { activeSubscribers: usage.liveHolders },
  };
};

export const reorderAddOnsService = async (orderedIds, actor, meta) => {
  const all = await prisma.planAddOn.findMany({ select: { id: true } });
  const known = new Set(all.map((a) => a.id));

  const unknown = orderedIds.filter((id) => !known.has(id));
  if (unknown.length) {
    throw new HttpError(404, `Unknown add-on id(s): ${unknown.join(", ")}`);
  }
  if (orderedIds.length !== all.length) {
    throw refuse(
      409,
      "ORDER_STALE",
      "The submitted order is stale or incomplete. Reload the add-on list and try again",
    );
  }

  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.planAddOn.update({ where: { id }, data: { sortOrder: index } }),
    ),
  );

  await logAdminAction(actor, meta, {
    action: "ADDON_REORDERED",
    module: "BILLING",
    description: `SuperAdmin "${actor?.name}" reordered ${orderedIds.length} add-on(s)`,
    metadata: { orderedIds },
  });

  return listAddOnsService();
};

export const deleteAddOnService = async (id, actor, meta) => {
  const existing = await prisma.$transaction(
    async (tx) => {
      const addOn = await findAddOnOrThrow(id, tx);
      const usage = (await getAddOnUsageMap([id], tx))[id];

      if (usage.hasHistory) {
        throw refuse(
          409,
          "ADDON_HAS_HISTORY",
          `This add-on has billing history (${usage.holdersEver} subscription record(s), ${usage.paymentsEver} payment(s), ${usage.invoicesEver} invoice(s), ${usage.intentsEver} checkout(s)) and cannot be deleted. Deactivate it instead.`,
          {
            holders: usage.holdersEver,
            payments: usage.paymentsEver,
            invoices: usage.invoicesEver,
            intents: usage.intentsEver,
          },
        );
      }

      await tx.planAddOn.delete({ where: { id } });
      return addOn;
    },
    { maxWait: 5000, timeout: 15000 },
  );

  await logAdminAction(actor, meta, {
    action: "ADDON_DELETED",
    module: "BILLING",
    description: `SuperAdmin "${actor?.name}" deleted add-on "${existing.name}" (${existing.key})`,
    ...auditTarget(existing),
    metadata: {
      key: existing.key,
      type: existing.type,
      pricePaise: existing.price,
      entitlementKey: existing.entitlementKey,
      entitlementValue: existing.entitlementValue,
    },
  });

  return { id: existing.id, name: existing.name, key: existing.key };
};
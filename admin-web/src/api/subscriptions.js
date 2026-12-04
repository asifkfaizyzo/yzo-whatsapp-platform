// admin-web/src/api/subscriptions.js (do not remove this comment)
import api from './axios';

const normalizeCycle = (cycle) => {
  if (!cycle) return undefined;
  const upper = String(cycle).trim().toUpperCase();
  if (upper === 'YEARLY') return 'ANNUAL';
  if (['MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(upper)) return upper;
  return undefined;
};

const normalizeReason = (reason) => {
  if (typeof reason !== 'string') return undefined;
  const trimmed = reason.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const toIsoDate = (val) => {
  if (!val) return undefined;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

/**
 * Fetch full subscription workspace data for a tenant:
 * returns { tenant, subscription, effectiveGraceDays, addOns, entitlements, usage, recentPayments, recentInvoices }
 */
export const getSubscriptionByTenantId = async (tenantId) => {
  try {
    const res = await api.get(`/subscriptions/${tenantId}`);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch subscription details',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Assign a new plan (COMPLIMENTARY, PAID_OFFLINE, or REQUIRE_ONLINE_PAYMENT)
 * Matches assignPlanSchema (z.strictObject)
 */
export const assignSubscriptionPlan = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const assignmentMode = raw.assignmentMode || 'COMPLIMENTARY';
  const body = {
    planId: String(raw.planId || raw.targetPlanId || '').trim(),
    billingCycle: normalizeCycle(raw.billingCycle) || 'MONTHLY',
    assignmentMode,
  };

  if (assignmentMode !== 'REQUIRE_ONLINE_PAYMENT') {
    if (raw.noExpiry === true) {
      body.noExpiry = true;
    } else if (raw.periodEnd) {
      const iso = toIsoDate(raw.periodEnd);
      if (iso) body.periodEnd = iso;
    }

    if (raw.graceDays !== undefined && raw.graceDays !== '') {
      body.graceDays = raw.graceDays === null ? null : Number(raw.graceDays);
    }

    if (raw.graceDebt && ['FORGIVE', 'DEDUCT'].includes(raw.graceDebt)) {
      body.graceDebt = raw.graceDebt;
    }
  }

  if (assignmentMode === 'PAID_OFFLINE' && raw.payment) {
    const payment = {
      method: raw.payment.method,
      reference: String(raw.payment.reference || '').trim(),
    };
    if (
      raw.payment.amountPaise !== undefined &&
      raw.payment.amountPaise !== null &&
      raw.payment.amountPaise !== ''
    ) {
      payment.amountPaise = Math.round(Number(raw.payment.amountPaise));
    }
    if (raw.payment.paidAt) {
      const paidIso = toIsoDate(raw.payment.paidAt);
      if (paidIso) payment.paidAt = paidIso;
    }
    body.payment = payment;
  }

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(`/subscriptions/${tenantId}/assign-plan`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to assign subscription plan',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Migrate plan (dryRun preview or final execution)
 * Matches migratePlanSchema (z.strictObject):
 * { planId, billingCycle?, dryRun, expectedAmountPaise?, reason? }
 */
export const migrateSubscriptionPlan = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const dryRun = Boolean(raw.dryRun);
  const body = {
    planId: String(raw.planId || raw.targetPlanId || raw.newPlanId || '').trim(),
    dryRun,
  };

  const billingCycle = normalizeCycle(raw.billingCycle);
  if (billingCycle) {
    body.billingCycle = billingCycle;
  }

  if (
    !dryRun &&
    raw.expectedAmountPaise !== undefined &&
    raw.expectedAmountPaise !== null &&
    raw.expectedAmountPaise !== ''
  ) {
    body.expectedAmountPaise = Math.round(Number(raw.expectedAmountPaise));
  }

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(`/subscriptions/${tenantId}/migrate-plan`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to migrate subscription plan',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Extend current billing period (days XOR newPeriodEnd)
 * Matches extendSchema (z.strictObject)
 */
export const extendSubscriptionPeriod = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {};
  if (raw.newPeriodEnd) {
    const iso = toIsoDate(raw.newPeriodEnd);
    if (iso) body.newPeriodEnd = iso;
  } else if (raw.days !== undefined && raw.days !== null && raw.days !== '') {
    body.days = Math.round(Number(raw.days));
  }

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(`/subscriptions/${tenantId}/extend`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to extend subscription period',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Extend grace period window (lengthen only)
 * Matches graceSchema (z.strictObject): { days, reason? }
 */
export const extendSubscriptionGrace = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {
    days: Math.round(Number(raw.days ?? raw.graceDays ?? 0)),
  };

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.put(`/subscriptions/${tenantId}/grace`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to extend grace window',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Block tenant subscription access
 * Matches blockSchema (z.strictObject): { reason }
 */
export const blockSubscription = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {
    reason: String(raw.reason || '').trim(),
  };

  try {
    const res = await api.post(`/subscriptions/${tenantId}/block`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to block subscription',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Unblock tenant subscription access
 * Matches unblockSchema (z.strictObject): { reason? }
 */
export const unblockSubscription = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {};
  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(`/subscriptions/${tenantId}/unblock`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to unblock subscription',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Discard pending staged plan
 */
export const clearStagedSubscriptionPlan = async (tenantId) => {
  try {
    const res = await api.delete(`/subscriptions/${tenantId}/pending-plan`);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to discard staged plan',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Fetch catalog of subscription plans for selection
 * Matches listPlansQuerySchema (z.strictObject):
 * { status?, planType?, visibility?, isPromo?, search?, includeArchived? }
 */
export const getPlansCatalog = async (params = { status: 'ACTIVE' }) => {
  const query = {};

  if (params.status) {
    query.status = params.status;
  } else if (params.isActive === true) {
    query.status = 'ACTIVE';
  }

  if (params.planType) query.planType = params.planType;
  if (params.visibility) query.visibility = params.visibility;
  if (params.search) query.search = params.search;
  if (params.isPromo !== undefined) query.isPromo = String(Boolean(params.isPromo));
  if (params.includeArchived !== undefined) {
    query.includeArchived = String(Boolean(params.includeArchived));
  }

  try {
    const res = await api.get('/plans', { params: query });
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch subscription plans',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Fetch entitlements definition registry
 */
export const getPlansRegistry = async () => {
  try {
    const res = await api.get('/plans/registry');
    return { success: true, data: res.data.data };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to fetch entitlement registry',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Update custom limits overrides
 * Matches updateLimitsSchema (z.strictObject): { limits, reason? }
 */
export const updateSubscriptionLimits = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {
    limits: raw.limits || {},
  };

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.put(`/subscriptions/${tenantId}/limits`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to update custom limits',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Grant tenant add-on
 * Matches grantAddOnSchema (z.strictObject): { addOnId, quantity, expiresAt?, reason? }
 */
export const grantTenantAddOn = async (tenantIdOrPayload, maybePayload = {}) => {
  const raw =
    typeof tenantIdOrPayload === 'object' && tenantIdOrPayload !== null
      ? tenantIdOrPayload
      : maybePayload;
  const tenantId =
    typeof tenantIdOrPayload === 'string' ? tenantIdOrPayload : raw?.tenantId;

  const body = {
    addOnId: String(raw.addOnId || '').trim(),
    quantity: Math.max(1, Math.round(Number(raw.quantity || 1))),
  };

  if (raw.expiresAt === null) {
    body.expiresAt = null;
  } else if (raw.expiresAt) {
    const iso = toIsoDate(raw.expiresAt);
    if (iso) body.expiresAt = iso;
  }

  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(`/subscriptions/${tenantId}/addons/grant`, body);
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to grant add-on',
      errors: err.response?.data?.errors,
    };
  }
};

/**
 * Revoke tenant add-on
 * Matches revokeAddOnSchema (z.strictObject): { reason? }
 */
export const revokeTenantAddOn = async (
  tenantIdOrAddOnId,
  maybeAddOnIdOrPayload = {},
  maybePayload = {}
) => {
  let tenantId = null;
  let tenantAddOnId = null;
  let raw = {};

  if (typeof tenantIdOrAddOnId === 'string' && typeof maybeAddOnIdOrPayload === 'string') {
    tenantId = tenantIdOrAddOnId;
    tenantAddOnId = maybeAddOnIdOrPayload;
    raw = maybePayload || {};
  } else {
    tenantAddOnId = tenantIdOrAddOnId;
    raw = maybeAddOnIdOrPayload || {};
    tenantId = raw.tenantId || null;
  }

  const body = {};
  const reason = normalizeReason(raw.reason);
  if (reason) body.reason = reason;

  try {
    const res = await api.post(
      `/subscriptions/${tenantId}/addons/${tenantAddOnId}/revoke`,
      body
    );
    return { success: true, data: res.data.data, message: res.data.message };
  } catch (err) {
    return {
      success: false,
      message: err.response?.data?.message || 'Failed to revoke add-on',
      errors: err.response?.data?.errors,
    };
  }
};
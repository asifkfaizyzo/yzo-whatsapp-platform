// backend/src/modules/superadmin/tenant/sradmin.tenant.service.js (do not remove this comment)

import prisma from "../../../config/prisma.js";
import {
  AuthError,
  ACCOUNT,
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
  effectiveSubscription,
  evaluateAccess,
} from "../../../lib/access/index.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRING_CARD_DAYS = 7;

// Active, non-deleted agents only (these are the ones that use seats).
const ACTIVE_AGENTS = { isActive: true, deletedAt: null };

// ---------------------------------------------------------------
// Selects. Never select passwords, reset tokens or merchant secrets.
// ---------------------------------------------------------------
const LIST_SUBSCRIPTION_SELECT = {
  planId: true,
  billingCycle: true,
  subscriptionStatus: true,
  planSource: true,
  moneyReceived: true,
  planPeriodStart: true,
  planPeriodEnd: true,
  graceEndsAt: true,
  gracePeriodDays: true,
  cancelRequestedAt: true,
  subscriptionBlockedAt: true,
  subscriptionBlockReason: true,
  autopayStatus: true,
  autopayMethod: true,
  plan: { select: { id: true, name: true, planType: true } },
  pendingPlanId: true,
  pendingBillingCycle: true,
  pendingPlanAssignedAt: true,
  pendingPlan: { select: { id: true, name: true, planType: true } },
};

const DETAIL_SUBSCRIPTION_SELECT = {
  ...LIST_SUBSCRIPTION_SELECT,
  planActivatedAt: true,
  dataDeletionDate: true,
  graceDebtDays: true,
  customLimitsOverride: true,
  subscriptionBlockedBy: true,
  pendingPlanAssignedBy: true,
};

const TENANT_BASE_SELECT = {
  id: true,
  tenantName: true,
  firstName: true,
  lastName: true,
  username: true,
  email: true,
  phone: true,
  isEmailVerified: true,
  authProvider: true,
  createdVia: true,
  createdAt: true,
  lastLoginAt: true,

  onboardingStatus: true,
  onboardingStep: true,
  onboardingCompletedAt: true,
  pendingExpiresAt: true,

  accountStatus: true,
  blockedAt: true,
  blockedReason: true,
  deletedAt: true,
  deletedEmail: true,
  deletedUsername: true,

  mustChangePassword: true,
  tempPasswordExpiresAt: true,
};

const TENANT_LIST_SELECT = {
  ...TENANT_BASE_SELECT,
  subscription: { select: LIST_SUBSCRIPTION_SELECT },
  _count: { select: { users: { where: ACTIVE_AGENTS } } },
};

const AGENT_SELECT = {
  id: true,
  name: true,
  email: true,
  username: true,
  isActive: true,
  availabilityStatus: true,
  lastLoginAt: true,
  createdAt: true,
  mustChangePassword: true,
  tempPasswordExpiresAt: true,
};

// Read-only integration summaries. Only non-sensitive config/health fields —
// never tokens, app secrets or webhook secrets.
const INTEGRATIONS_WHATSAPP_SELECT = {
  whatsappPhoneId: true,
  whatsappWabaId: true,
  whatsappCatalogId: true,
};

const INTEGRATIONS_SOCIAL_SELECT = {
  facebookPageId: true,
  facebookPageName: true,
  instagramAccountId: true,
  instagramUsername: true,
};

const INTEGRATIONS_ZOHO_SELECT = {
  zohoAccountId: true,
  zohoDataCenter: true,
  zohoApiDomain: true,
  zohoAccountEmail: true,
  zohoConnectionStatus: true,
  zohoConnectedAt: true,
  zohoTokenExpiresAt: true,
  zohoScopes: true,
};

// Merchant gateway health surfaced alongside the subscription (Razorpay).
const MERCHANT_GATEWAY_SELECT = {
  razorpayAuthType: true,
  razorpayAccountStatus: true,
  razorpayKycStatus: true,
  razorpayKeyId: true, // presence only; shaped to a boolean below, never returned raw
  enableOnlinePayment: true,
  enableCod: true,
  defaultCurrency: true,
  paymentLinkExpiryMins: true,
  autoConfirmOnPayment: true,
};

const TENANT_DETAIL_SELECT = {
  ...TENANT_BASE_SELECT,
  companySize: true,
  industry: true,
  websiteUrl: true,
  address: true,
  country: true,
  useCase: true,
  timezone: true,
  updatedAt: true,
  staleWarningSentAt: true,
  blockedBy: true,
  lastUnblockedAt: true,
  deletedBy: true,
  passwordChangedAt: true,
  tempPasswordEnc: true, // only used to compute revealAvailable; never returned
  whatsapp: { select: INTEGRATIONS_WHATSAPP_SELECT },
  social: { select: INTEGRATIONS_SOCIAL_SELECT },
  zoho: { select: INTEGRATIONS_ZOHO_SELECT },
  subscription: {
    select: { ...DETAIL_SUBSCRIPTION_SELECT, ...MERCHANT_GATEWAY_SELECT },
  },
  users: {
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: AGENT_SELECT,
  },
  _count: {
    select: {
      users: { where: ACTIVE_AGENTS },
      contacts: true,
      broadcasts: true,
      templates: true,
      flows: true,
    },
  },
};

// ---------------------------------------------------------------
// Subscription filter: mirrors effectiveSubscription() in the DB.
// ---------------------------------------------------------------
const subIs = (where) => ({ subscription: { is: where } });

export const subscriptionStateWhere = (value, now) => {
  switch (value) {
    case "NONE":
      return {
        OR: [
          { subscription: { is: null } },
          subIs({ subscriptionStatus: SUBSCRIPTION.NONE }),
        ],
      };
    case "TRIALING":
      return subIs({
        subscriptionStatus: SUBSCRIPTION.TRIALING,
        planPeriodEnd: { gte: now },
      });
    case "ACTIVE":
      return subIs({
        subscriptionStatus: SUBSCRIPTION.ACTIVE,
        OR: [{ planPeriodEnd: null }, { planPeriodEnd: { gte: now } }],
      });
    case "GRACE":
      return subIs({
        subscriptionStatus: SUBSCRIPTION.ACTIVE,
        planPeriodEnd: { lt: now },
        graceEndsAt: { gte: now },
      });
    case "EXPIRED":
      return {
        OR: [
          subIs({ subscriptionStatus: SUBSCRIPTION.EXPIRED }),
          subIs({
            subscriptionStatus: SUBSCRIPTION.TRIALING,
            OR: [{ planPeriodEnd: null }, { planPeriodEnd: { lt: now } }],
          }),
          subIs({
            subscriptionStatus: SUBSCRIPTION.ACTIVE,
            planPeriodEnd: { lt: now },
            OR: [{ graceEndsAt: null }, { graceEndsAt: { lt: now } }],
          }),
        ],
      };
    case "BLOCKED":
      return subIs({ subscriptionStatus: SUBSCRIPTION.BLOCKED });
    default:
      return {};
  }
};

// TRIALING or ACTIVE with the paid period ending within N days.
export const expiringWhere = (days, now) =>
  subIs({
    subscriptionStatus: { in: [SUBSCRIPTION.TRIALING, SUBSCRIPTION.ACTIVE] },
    planPeriodEnd: { gte: now, lte: new Date(now.getTime() + days * DAY_MS) },
  });

const buildWhere = (f, now) => {
  const and = [];

  // Deleted tenants are hidden unless asked for.
  and.push(
    f.account
      ? { accountStatus: f.account }
      : { accountStatus: { not: ACCOUNT.DELETED } },
  );

  if (f.onboarding) and.push({ onboardingStatus: f.onboarding });

  if (f.search) {
    const contains = { contains: f.search, mode: "insensitive" };
    and.push({
      OR: [
        { tenantName: contains },
        { email: contains },
        { username: contains },
        { firstName: contains },
        { lastName: contains },
        { deletedEmail: contains },
        { deletedUsername: contains },
      ],
    });
  }

  if (f.subscription) and.push(subscriptionStateWhere(f.subscription, now));

  if (f.autopay) {
    and.push(
      f.autopay === "NOT_APPLICABLE"
        ? {
            OR: [
              { subscription: { is: null } },
              subIs({ autopayStatus: "NOT_APPLICABLE" }),
            ],
          }
        : subIs({ autopayStatus: f.autopay }),
    );
  }

  if (f.planId) and.push(subIs({ planId: f.planId }));
  if (f.planSource) and.push(subIs({ planSource: f.planSource }));

  if (f.createdFrom || f.createdTo) {
    and.push({
      createdAt: {
        ...(f.createdFrom ? { gte: f.createdFrom } : {}),
        ...(f.createdTo ? { lte: f.createdTo } : {}),
      },
    });
  }

  if (f.neverLoggedIn === true) and.push({ lastLoginAt: null });
  if (f.expiringWithinDays) and.push(expiringWhere(f.expiringWithinDays, now));

  return { AND: and };
};

const buildOrderBy = (sortBy, sortOrder) => {
  if (sortBy === "lastLoginAt") {
    return [{ lastLoginAt: { sort: sortOrder, nulls: "last" } }, { id: sortOrder }];
  }
  return [{ [sortBy]: sortOrder }, { id: sortOrder }];
};

// ---------------------------------------------------------------
// Shaping
// ---------------------------------------------------------------
const isExpired = (date, now) => !!date && date.getTime() <= now.getTime();

const shapeAgent = (agent, now) => ({
  id: agent.id,
  name: agent.name,
  email: agent.email,
  username: agent.username,
  isActive: agent.isActive,
  availabilityStatus: agent.availabilityStatus,
  lastLoginAt: agent.lastLoginAt,
  createdAt: agent.createdAt,
  mustChangePassword: agent.mustChangePassword,
  tempPasswordExpiresAt: agent.tempPasswordExpiresAt,
  tempPasswordExpired: agent.mustChangePassword && isExpired(agent.tempPasswordExpiresAt, now),
});

const shapeTenant = (t, now, { detail = false } = {}) => {
  const deleted = t.accountStatus === ACCOUNT.DELETED;
  const sub = t.subscription ?? null;
  const subForEval = sub ?? { subscriptionStatus: SUBSCRIPTION.NONE };

  const eff = effectiveSubscription(subForEval, now);
  const subState = eff.inGrace ? SUBSCRIPTION_GRACE : eff.state;

  // The tenant's own verdict (not the logged-in person's), so the forced
  // password change flag is ignored here.
  let access = null;
  if (!deleted) {
    const verdict = evaluateAccess({ ...t, mustChangePassword: false }, subForEval, now);
    access = {
      state: verdict.state,
      code: verdict.code,
      reason: verdict.reason,
      canLogin: verdict.canLogin,
      canUseApp: verdict.canUseApp,
      canUseBilling: verdict.canUseBilling,
      billingOnly: verdict.billingOnly,
    };
  }

  const tempActive =
    t.mustChangePassword && !!t.tempPasswordExpiresAt && !isExpired(t.tempPasswordExpiresAt, now);

  const out = {
    id: t.id,
    tenantName: t.tenantName,
    firstName: t.firstName,
    lastName: t.lastName,
    username: t.username ?? t.deletedUsername ?? null,
    email: t.email ?? t.deletedEmail ?? null,
    phone: t.phone,
    isEmailVerified: t.isEmailVerified,
    authProvider: t.authProvider,
    createdVia: t.createdVia,
    createdAt: t.createdAt,
    lastLoginAt: t.lastLoginAt,

    onboarding: {
      status: t.onboardingStatus,
      step: t.onboardingStep,
      completedAt: t.onboardingCompletedAt,
      pendingExpiresAt: t.pendingExpiresAt,
    },

    account: {
      status: t.accountStatus,
      blockedAt: t.blockedAt,
      blockedReason: t.blockedReason,
      deletedAt: t.deletedAt,
    },

    subscription: {
      state: subState,
      storedState: sub?.subscriptionStatus ?? SUBSCRIPTION.NONE,
      inGrace: !!eff.inGrace,
      planId: sub?.planId ?? null,
      planName: sub?.plan?.name ?? null,
      planType: sub?.plan?.planType ?? null,
      billingCycle: sub?.billingCycle ?? null,
      planSource: sub?.planSource ?? null,
      moneyReceived: sub?.moneyReceived ?? false,
      periodStart: sub?.planPeriodStart ?? null,
      periodEnd: sub?.planPeriodEnd ?? null,
      graceEndsAt: sub?.graceEndsAt ?? null,
      graceDaysOverride: sub?.gracePeriodDays ?? null,
      cancelRequestedAt: sub?.cancelRequestedAt ?? null,
      pendingPlan: sub?.pendingPlan
        ? { id: sub.pendingPlan.id, name: sub.pendingPlan.name, planType: sub.pendingPlan.planType }
        : null,
      pendingBillingCycle: sub?.pendingBillingCycle ?? null,
      pendingPlanAssignedAt: sub?.pendingPlanAssignedAt ?? null,
      block:
        sub?.subscriptionStatus === SUBSCRIPTION.BLOCKED
          ? {
              blockedAt: sub.subscriptionBlockedAt,
              reason: sub.subscriptionBlockReason,
              paidThrough: eff.paidThrough,
            }
          : null,
    },

    autopay: {
      status: sub?.autopayStatus ?? "NOT_APPLICABLE",
      method: sub?.autopayMethod ?? null,
    },

    credentials: {
      mustChangePassword: t.mustChangePassword,
      tempPasswordExpiresAt: t.tempPasswordExpiresAt,
      tempPasswordActive: tempActive,
      tempPasswordExpired: t.mustChangePassword && isExpired(t.tempPasswordExpiresAt, now),
    },

    access,
  };

  if (!detail) {
    out.counts = { activeAgents: t._count?.users ?? 0 };
    return out;
  }

  out.company = { companySize: t.companySize ?? null };
  out.profile = {
    industry: t.industry ?? null,
    websiteUrl: t.websiteUrl ?? null,
    address: t.address ?? null,
    country: t.country ?? null,
    useCase: t.useCase ?? null,
    timezone: t.timezone ?? null,
  };
  out.updatedAt = t.updatedAt ?? null;
  out.onboarding.staleWarningSentAt = t.staleWarningSentAt;
  out.account.blockedBy = t.blockedBy;
  out.account.lastUnblockedAt = t.lastUnblockedAt;
  out.account.deletedBy = t.deletedBy;
  out.credentials.passwordChangedAt = t.passwordChangedAt;
  out.credentials.revealAvailable = tempActive && !!t.tempPasswordEnc;
  out.subscription.planActivatedAt = sub?.planActivatedAt ?? null;
  out.subscription.pendingPlanAssignedBy = sub?.pendingPlanAssignedBy ?? null;
  out.subscription.dataDeletionDate = sub?.dataDeletionDate ?? null;
  out.subscription.graceDebtDays = sub?.graceDebtDays ?? 0;
  out.subscription.customLimitsOverride = sub?.customLimitsOverride ?? {};

  // Read-only integration summaries (never tokens or app secrets).
  // Relations may arrive as a single object or (defensively) as an array.
  const waRow = Array.isArray(t.whatsapp) ? (t.whatsapp[0] ?? null) : (t.whatsapp ?? null);
  const socialRow = Array.isArray(t.social) ? (t.social[0] ?? null) : (t.social ?? null);
  const zohoRow = Array.isArray(t.zoho) ? (t.zoho[0] ?? null) : (t.zoho ?? null);

    out.integrations = {
    whatsapp: waRow
      ? {
          whatsappPhoneId: waRow.whatsappPhoneId ?? null,
          whatsappWabaId: waRow.whatsappWabaId ?? null,
          whatsappCatalogId: waRow.whatsappCatalogId ?? null,
          isLive: Boolean(waRow.whatsappPhoneId && waRow.whatsappWabaId),
          status: Boolean(waRow.whatsappPhoneId && waRow.whatsappWabaId) ? 'CONNECTED' : 'NOT_CONFIGURED',
        }
      : null,
    social: socialRow
      ? {
          facebookPageId: socialRow.facebookPageId ?? null,
          facebookPageName: socialRow.facebookPageName ?? null,
          instagramAccountId: socialRow.instagramAccountId ?? null,
          instagramUsername: socialRow.instagramUsername ?? null,
          pageId: socialRow.facebookPageId ?? null,
          pageName: socialRow.facebookPageName ?? null,
          isInstagramLinked: Boolean(socialRow.instagramAccountId || socialRow.instagramUsername),
          status: Boolean(socialRow.facebookPageId || socialRow.instagramAccountId) ? 'CONNECTED' : 'DISCONNECTED',
        }
      : null,
    zoho: zohoRow
      ? {
          zohoAccountId: zohoRow.zohoAccountId ?? null,
          zohoDataCenter: zohoRow.zohoDataCenter ?? null,
          zohoApiDomain: zohoRow.zohoApiDomain ?? null,
          zohoAccountEmail: zohoRow.zohoAccountEmail ?? null,
          zohoConnectionStatus: zohoRow.zohoConnectionStatus ?? 'DISCONNECTED',
          zohoConnectedAt: zohoRow.zohoConnectedAt ?? null,
          zohoScopes: zohoRow.zohoScopes ?? null,
          isConnected: zohoRow.zohoConnectionStatus === 'CONNECTED',
          syncHealth: zohoRow.zohoConnectionStatus === 'CONNECTED' ? 'HEALTHY' : 'DISCONNECTED',
        }
      : null,
    merchantGateway: sub
      ? {
          authType: sub.razorpayAuthType ?? null,
          accountStatus: sub.razorpayAccountStatus ?? null,
          kycStatus: sub.razorpayKycStatus ?? null,
          hasKeys: !!sub.razorpayKeyId,
          enableOnlinePayment: sub.enableOnlinePayment ?? false,
          enableCod: sub.enableCod ?? false,
          defaultCurrency: sub.defaultCurrency ?? null,
          paymentLinkExpiryMins: sub.paymentLinkExpiryMins ?? null,
          autoConfirmOnPayment: sub.autoConfirmOnPayment ?? false,
        }
      : null,
  };
  return out;
};

// ---------------------------------------------------------------
// LIST
// ---------------------------------------------------------------
export const listTenantsService = async (filters) => {
  const now = new Date();
  const where = buildWhere(filters, now);

  const [rows, total] = await Promise.all([
    prisma.tenant.findMany({
      where,
      select: TENANT_LIST_SELECT,
      orderBy: buildOrderBy(filters.sortBy, filters.sortOrder),
      skip: (filters.page - 1) * filters.limit,
      take: filters.limit,
    }),
    prisma.tenant.count({ where }),
  ]);

  return {
    items: rows.map((row) => shapeTenant(row, now)),
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total,
      totalPages: Math.ceil(total / filters.limit),
    },
  };
};

// ---------------------------------------------------------------
// STATS
// ---------------------------------------------------------------
export const getTenantStatsService = async () => {
  const now = new Date();
  const live = { accountStatus: { not: ACCOUNT.DELETED } };
  const subStates = ["NONE", "TRIALING", "ACTIVE", "GRACE", "BLOCKED", "EXPIRED"];

  const [onboardingRows, accountRows, neverLoggedIn, expiringCount, ...subCounts] =
    await Promise.all([
      prisma.tenant.groupBy({ by: ["onboardingStatus"], where: live, _count: { _all: true } }),
      prisma.tenant.groupBy({ by: ["accountStatus"], _count: { _all: true } }),
      prisma.tenant.count({ where: { ...live, lastLoginAt: null } }),
      prisma.tenant.count({
        where: { AND: [live, expiringWhere(EXPIRING_CARD_DAYS, now)] },
      }),
      ...subStates.map((state) =>
        prisma.tenant.count({ where: { AND: [live, subscriptionStateWhere(state, now)] } }),
      ),
    ]);

  const onboarding = { PENDING: 0, ONBOARDING: 0, COMPLETED: 0 };
  for (const row of onboardingRows) onboarding[row.onboardingStatus] = row._count._all;

  const account = { ACTIVE: 0, BLOCKED: 0, DELETED: 0 };
  for (const row of accountRows) account[row.accountStatus] = row._count._all;

  const subscription = {};
  subStates.forEach((state, i) => {
    subscription[state === "GRACE" ? SUBSCRIPTION_GRACE : state] = subCounts[i];
  });

  return {
    total: account.ACTIVE + account.BLOCKED,
    onboarding,
    account,
    subscription,
    expiringSoon: { days: EXPIRING_CARD_DAYS, count: expiringCount },
    neverLoggedIn,
    generatedAt: now,
  };
};

// ---------------------------------------------------------------
// DETAIL
// ---------------------------------------------------------------
export const getTenantByIdService = async (id) => {
  const now = new Date();

  const [tenant, agentTotal] = await Promise.all([
    prisma.tenant.findUnique({ where: { id }, select: TENANT_DETAIL_SELECT }),
    prisma.user.count({ where: { tenantId: id, deletedAt: null } }),
  ]);

  if (!tenant) throw new AuthError("Tenant not found", 404, "NOT_FOUND");

  const shaped = shapeTenant(tenant, now, { detail: true });
  shaped.counts = {
    agents: agentTotal,
    activeAgents: tenant._count.users,
    contacts: tenant._count.contacts,
    broadcasts: tenant._count.broadcasts,
    templates: tenant._count.templates,
    flows: tenant._count.flows,
  };
  shaped.agents = tenant.users.map((agent) => shapeAgent(agent, now));
  return shaped;
};
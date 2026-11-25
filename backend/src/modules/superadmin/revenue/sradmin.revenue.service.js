// backend/src/modules/superadmin/revenue/sradmin.revenue.service.js (do not remove this comment)


import prisma from "../../../config/prisma.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  effectiveSubscription,
  SUBSCRIPTION_GRACE,
} from "../../../lib/access/index.js";


// All money here is integer paise (Payment / Invoice / plan prices).
const PAID_STATUSES = ["CAPTURED", "PARTIALLY_REFUNDED"];
const IN_FLIGHT_STATUSES = ["CREATED", "PENDING", "AUTHORIZED"];
const ALL_PAYMENT_STATUSES = [
  "CREATED",
  "PENDING",
  "AUTHORIZED",
  "CAPTURED",
  "FAILED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "CANCELLED",
];


const netOf = (agg) =>
  Number(agg?._sum?.totalAmount || 0) - Number(agg?._sum?.refundedAmount || 0);


// "Paying" = ACTIVE, real money received (online or offline), and not lapsed.
// Admin-assigned plans with no payment and trials never count as revenue.
const payingWhere = (now) => ({
  subscriptionStatus: "ACTIVE",
  moneyReceived: true,
  OR: [{ planPeriodEnd: null }, { planPeriodEnd: { gt: now } }],
});


const monthlyPaise = (plan, cycle) => {
  if (!plan) return 0;
  const monthly = Number(plan.monthlyPrice || 0);
  if (cycle === "ANNUAL") {
    const annual = Number(plan.annualPrice || 0);
    return annual > 0 ? Math.round(annual / 12) : monthly;
  }
  if (cycle === "QUARTERLY") {
    const quarterly = Number(plan.quarterlyPrice || 0);
    return quarterly > 0 ? Math.round(quarterly / 3) : monthly;
  }
  return monthly;
};


const PAYMENT_ROW_INCLUDE = {
  tenant: {
    select: {
      id: true,
      tenantName: true,
      email: true,
      deletedEmail: true,
      phone: true,
    },
  },
  addOn: { select: { id: true, name: true } },
  invoice: { select: { id: true, invoiceNumber: true, pdfUrl: true } },
};


const mapPaymentRow = (p) => ({
  id: p.id,
  invoiceId: p.invoice?.id ?? null,
  invoiceNumber: p.invoice?.invoiceNumber ?? null,
  invoiceUrl: p.invoice?.pdfUrl ?? null,
  tenantId: p.tenantId,
  tenantName: p.tenant?.tenantName || "Unknown Tenant",
  tenantEmail: p.tenant?.email || p.tenant?.deletedEmail || "",
  purchaseType: p.purchaseType,
  source: p.source,
  planName: p.planName || p.addOn?.name || "Plan / Add-On",
  billingCycle: p.billingCycle || null,
  quantity: p.quantity,
  baseAmount: Number(p.baseAmount || 0),
  gstAmount: Number(p.gstAmount || 0),
  amount: Number(p.totalAmount || 0),
  refundedAmount: Number(p.refundedAmount || 0),
  currency: p.currency || "INR",
  status: p.status,
  paymentMethod:
    p.paymentMethod ||
    (p.source === "OFFLINE" ? p.offlineMethod || "offline" : "razorpay"),
  razorpayPaymentId: p.razorpayPaymentId,
  razorpayOrderId: p.razorpayOrderId,
  razorpaySubscriptionId: p.razorpaySubscriptionId,
  offlineMethod: p.offlineMethod,
  offlineReference: p.offlineReference,
  flag: p.flag,
  flagNote: p.flagNote,
  failureReason: p.failureReason,
  paidAt: p.paidAt,
  createdAt: p.createdAt,
});


// ─────────────────────────────────────────────────────────────────────────────
// 1. PLATFORM REVENUE STATS (Dashboard summary widget)
// ─────────────────────────────────────────────────────────────────────────────
export const getPlatformRevenueStatsService = async () => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);


  const [totalAgg, monthlyAgg, activePlans] = await Promise.all([
    prisma.payment.aggregate({
      where: { status: { in: PAID_STATUSES } },
      _sum: { totalAmount: true, refundedAmount: true },
    }),
    prisma.payment.aggregate({
      where: { status: { in: PAID_STATUSES }, paidAt: { gte: startOfMonth } },
      _sum: { totalAmount: true, refundedAmount: true },
    }),
    prisma.tenantSubscription.count({ where: payingWhere(now) }),
  ]);


  const totalRevenue = netOf(totalAgg);
  const monthlyRevenue = netOf(monthlyAgg);
  const arpu = activePlans > 0 ? Math.round(monthlyRevenue / activePlans) : 0;


  return {
    totalRevenue,
    monthlyRevenue,
    activePlans,
    arpu,
    currency: "INR",
  };
};


// ─────────────────────────────────────────────────────────────────────────────
// 2. DETAILED REVENUE STATS (Revenue analytics page)
// ─────────────────────────────────────────────────────────────────────────────
export const getRevenueStatsService = async () => {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);


  const [
    totalPaidAgg,
    monthlyPaidAgg,
    inFlightAgg,
    failedPaymentsCount,
    refundAgg,
    payingSubs,
    churnedThisMonth,
    plans,
    recentPayments,
  ] = await Promise.all([
    prisma.payment.aggregate({
      where: { status: { in: PAID_STATUSES } },
      _sum: { totalAmount: true, refundedAmount: true },
    }),
    prisma.payment.aggregate({
      where: { status: { in: PAID_STATUSES }, paidAt: { gte: startOfMonth } },
      _sum: { totalAmount: true, refundedAmount: true },
    }),
    prisma.payment.aggregate({
      where: { status: { in: IN_FLIGHT_STATUSES } },
      _sum: { totalAmount: true },
    }),
    prisma.payment.count({ where: { status: "FAILED" } }),
    prisma.payment.aggregate({
      where: { refundedAmount: { gt: 0 } },
      _sum: { refundedAmount: true },
      _count: { _all: true },
    }),
    prisma.tenantSubscription.findMany({
      where: payingWhere(now),
      select: {
        billingCycle: true,
        plan: {
          select: { monthlyPrice: true, quarterlyPrice: true, annualPrice: true },
        },
      },
    }),
    // Paying customers whose plan lapsed into EXPIRED this month (period end this month).
    prisma.tenantSubscription.count({
      where: {
        subscriptionStatus: "EXPIRED",
        moneyReceived: true,
        planPeriodEnd: { gte: startOfMonth, lte: now },
      },
    }),
    prisma.subscriptionPlan.findMany({
      where: { status: { not: "ARCHIVED" } },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        monthlyPrice: true,
        _count: {
          select: {
            tenantSubscriptions: {
              where: { subscriptionStatus: { in: ["TRIALING", "ACTIVE"] } },
            },
          },
        },
      },
    }),
    prisma.payment.findMany({
      where: { status: { in: PAID_STATUSES }, paidAt: { gte: sixMonthsAgo } },
      select: {
        totalAmount: true,
        refundedAmount: true,
        paidAt: true,
        createdAt: true,
      },
    }),
  ]);


  const totalConfirmed = netOf(totalPaidAgg);
  const monthlyConfirmed = netOf(monthlyPaidAgg);
  const pendingInvoicesAmount = Number(inFlightAgg._sum.totalAmount || 0);


  const activeSubsCount = payingSubs.length;
  const mrr = payingSubs.reduce(
    (sum, s) => sum + monthlyPaise(s.plan, s.billingCycle),
    0,
  );
  const arr = mrr * 12;
  const arpu = activeSubsCount > 0 ? Math.round(mrr / activeSubsCount) : 0;


  const churnBase = activeSubsCount + churnedThisMonth;
  const churnRate =
    churnBase > 0
      ? Number(((churnedThisMonth / churnBase) * 100).toFixed(1))
      : 0;


  const planDistribution = plans.map((p) => ({
    id: p.id,
    name: p.name,
    count: p._count.tenantSubscriptions,
    monthlyPrice: Number(p.monthlyPrice || 0),
  }));


  const monthBuckets = new Map();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleString("en-US", {
      month: "short",
      year: "numeric",
    });
    monthBuckets.set(key, { month: label, revenue: 0 });
  }


  for (const pay of recentPayments) {
    const dt = pay.paidAt || pay.createdAt;
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    if (monthBuckets.has(key)) {
      monthBuckets.get(key).revenue +=
        Number(pay.totalAmount || 0) - Number(pay.refundedAmount || 0);
    }
  }


  return {
    totalConfirmed,
    monthlyConfirmed,
    pendingInvoicesAmount, // payments still in flight (CREATED / PENDING / AUTHORIZED)
    failedPaymentsCount,
    refundedAmount: Number(refundAgg._sum.refundedAmount || 0),
    refundedCount: Number(refundAgg._count?._all || 0),
    activeSubsCount,
    arpu,
    mrr,
    arr,
    churnRate,
    planDistribution,
    revenueByMonth: Array.from(monthBuckets.values()),
    currency: "INR",
  };
};


// ─────────────────────────────────────────────────────────────────────────────
// 3. PAGINATED REVENUE PAYMENTS LEDGER (one row per Payment attempt)
// ─────────────────────────────────────────────────────────────────────────────
const buildStatusFilter = (status) => {
  const normalized = String(status).trim().toUpperCase();
  if (normalized === "PAID") return "CAPTURED";
  if (normalized === "PENDING") return { in: IN_FLIGHT_STATUSES };
  if (normalized === "FAILED") return { in: ["FAILED", "CANCELLED"] };
  if (normalized === "REFUND" || normalized === "REFUNDED") {
    return { in: ["REFUNDED", "PARTIALLY_REFUNDED"] };
  }
  if (ALL_PAYMENT_STATUSES.includes(normalized)) return normalized;
  throw new HttpError(400, `Unknown payment status "${status}"`, "VALIDATION_ERROR");
};


export const getRevenuePaymentsService = async ({
  page = 1,
  limit = 20,
  search = "",
  status = "",
} = {}) => {
  const pageNum = Math.max(1, Number(page) || 1);
  const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (pageNum - 1) * limitNum;


  const where = {};


  if (status && String(status).toLowerCase() !== "all") {
    where.status = buildStatusFilter(status);
  }


  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { planName: { contains: q, mode: "insensitive" } },
      { razorpayPaymentId: { contains: q, mode: "insensitive" } },
      { razorpayOrderId: { contains: q, mode: "insensitive" } },
      { offlineReference: { contains: q, mode: "insensitive" } },
      { invoice: { invoiceNumber: { contains: q, mode: "insensitive" } } },
      { tenant: { tenantName: { contains: q, mode: "insensitive" } } },
      { tenant: { email: { contains: q, mode: "insensitive" } } },
    ];
  }


  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      skip,
      take: limitNum,
      orderBy: { createdAt: "desc" },
      include: PAYMENT_ROW_INCLUDE,
    }),
    prisma.payment.count({ where }),
  ]);


  return {
    payments: rows.map(mapPaymentRow),
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
    },
  };
};


// ─────────────────────────────────────────────────────────────────────────────
// 4. TENANT BILLING DETAIL (SuperAdmin tenant drawer / detail view)
// ─────────────────────────────────────────────────────────────────────────────
const SUBSCRIPTION_DETAIL_SELECT = {
  planId: true,
  billingCycle: true,
  subscriptionStatus: true,
  planSource: true,
  moneyReceived: true,
  planActivatedAt: true,
  planPeriodStart: true,
  planPeriodEnd: true,
  gracePeriodDays: true,
  graceEndsAt: true,
  graceDebtDays: true,
  cancelRequestedAt: true,
  cancellationReason: true,
  dataDeletionDate: true,
  subscriptionBlockedAt: true,
  subscriptionBlockedBy: true,
  subscriptionBlockReason: true,
  customLimitsOverride: true,
  autopayStatus: true,
  autopayMethod: true,
  plan: { select: { id: true, name: true, planType: true } },
};


export const getTenantBillingDetailService = async (tenantId) => {
  const now = new Date();


  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      tenantName: true,
      email: true,
      deletedEmail: true,
      phone: true,
      onboardingStatus: true,
      accountStatus: true,
      createdAt: true,
      deletedAt: true,
      subscription: { select: SUBSCRIPTION_DETAIL_SELECT },
    },
  });


  if (!tenant) {
    throw new HttpError(404, "Tenant not found");
  }


  const [payments, invoices, addOns, creditPools, paidAgg] = await Promise.all([
    prisma.payment.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: PAYMENT_ROW_INCLUDE,
    }),
    prisma.invoice.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        invoiceNumber: true,
        purchaseType: true,
        planName: true,
        billingCycle: true,
        amount: true,
        baseAmount: true,
        gstAmount: true,
        status: true,
        billingPeriodStart: true,
        billingPeriodEnd: true,
        createdAt: true,
      },
    }),
    prisma.tenantAddOn.findMany({
      where: { tenantId },
      include: { addOn: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.tenantCreditPool.findMany({ where: { tenantId } }),
    prisma.payment.aggregate({
      where: { tenantId, status: { in: PAID_STATUSES } },
      _sum: { totalAmount: true, refundedAmount: true },
    }),
  ]);


  const sub = tenant.subscription;
  let subscription = null;
  if (sub) {
    const eff = effectiveSubscription(sub, now);
    subscription = {
      planId: sub.planId,
      planName: sub.plan?.name || "Unassigned",
      planType: sub.plan?.planType || null,
      subscriptionStatus: sub.subscriptionStatus, // stored
      effectiveStatus: eff.inGrace ? SUBSCRIPTION_GRACE : eff.state, // what access follows
      inGrace: Boolean(eff.inGrace),
      billingCycle: sub.billingCycle,
      planSource: sub.planSource,
      moneyReceived: sub.moneyReceived,
      planActivatedAt: sub.planActivatedAt,
      planPeriodStart: sub.planPeriodStart,
      planPeriodEnd: sub.planPeriodEnd,
      gracePeriodDays: sub.gracePeriodDays,
      graceEndsAt: sub.graceEndsAt,
      graceDebtDays: sub.graceDebtDays,
      cancelRequestedAt: sub.cancelRequestedAt,
      cancellationReason: sub.cancellationReason,
      dataDeletionDate: sub.dataDeletionDate,
      subscriptionBlockedAt: sub.subscriptionBlockedAt,
      subscriptionBlockedBy: sub.subscriptionBlockedBy,
      subscriptionBlockReason: sub.subscriptionBlockReason,
      customLimitsOverride: sub.customLimitsOverride,
      autopayStatus: sub.autopayStatus,
      autopayMethod: sub.autopayMethod,
    };
  }


  return {
    tenant: {
      id: tenant.id,
      tenantName: tenant.tenantName,
      email: tenant.email || tenant.deletedEmail || null,
      phone: tenant.phone,
      onboardingStatus: tenant.onboardingStatus,
      accountStatus: tenant.accountStatus,
      createdAt: tenant.createdAt,
      deletedAt: tenant.deletedAt,
    },
    subscription,
    totalSpent: netOf(paidAgg),
    payments: payments.map(mapPaymentRow),
    invoices,
    addOns,
    creditPools,
  };
};


// ─────────────────────────────────────────────────────────────────────────────
// 5. INVOICE LOOKUP BY PAYMENT ID
// ─────────────────────────────────────────────────────────────────────────────
export const getInvoiceUrlService = async (paymentId) => {
  const invoice = await prisma.invoice.findUnique({
    where: { paymentId },
    select: {
      id: true,
      invoiceNumber: true,
      pdfUrl: true,
    },
  });


  if (!invoice) {
    throw new HttpError(404, "Invoice not found");
  }


  return {
    id: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    invoiceUrl: invoice.pdfUrl,
  };
};
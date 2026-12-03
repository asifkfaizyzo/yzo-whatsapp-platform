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
export const ASSIGNMENT_MODES = ["COMPLIMENTARY", "PAID_OFFLINE", "REQUIRE_ONLINE_PAYMENT"];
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
    // COMPLIMENTARY = free, active now. PAID_OFFLINE = money already received, active now.
    // REQUIRE_ONLINE_PAYMENT = staged; the tenant pays online at checkout.
    assignmentMode: z.enum(ASSIGNMENT_MODES),
    payment: paymentSchema.optional(), // PAID_OFFLINE only
    // undefined keeps the tenant's current override, null clears it, 0 = no grace.
    graceDays: z.number().int().min(0).max(365).nullable().optional(),
    // Only matters when the tenant is in grace right now. FORGIVE = the typed end date is final.
    // DEDUCT = the overdue days are subtracted from the typed end date.
    graceDebt: z.enum(["FORGIVE", "DEDUCT"]).optional(), // omitted = FORGIVE
    reason: optionalReason,
  })
  .superRefine((v, ctx) => {
    const add = (path, message) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.noExpiry && v.periodEnd) add("periodEnd", "Choose an end date or no expiry, not both");
    if (v.graceDebt === "DEDUCT" && v.noExpiry) {
      add("graceDebt", "Deducting grace days needs an end date. Choose a date, or forgive the days.");
    }
    // Neither periodEnd nor noExpiry is fine: the server defaults the end date from the cycle.
    if (v.assignmentMode === "PAID_OFFLINE") {
      if (!v.payment) add("payment", "Offline payment details are required for a paid-offline assignment");
      if (v.noExpiry) add("noExpiry", "A plan with payment needs an end date");
    } else if (v.payment) {
      add("payment", "Payment details are only accepted for a paid-offline assignment");
    }
    if (v.assignmentMode === "REQUIRE_ONLINE_PAYMENT") {
      const online = "is decided at checkout when the tenant pays online";
      if (v.periodEnd) add("periodEnd", `The end date ${online}`);
      if (v.noExpiry) add("noExpiry", `Expiry ${online}`);
      if (v.graceDays !== undefined) add("graceDays", "Grace override cannot be set when staging an online payment");
      if (v.graceDebt !== undefined) add("graceDebt", "Grace debt handling does not apply when staging an online payment");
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



// ── Migrate a subscriber to another plan ─────────────────────────────────────
// Two calls: dryRun:true returns the preview, then the real call must echo the
// price the admin saw. The server refuses if the plan's price changed in between.
export const migratePlanSchema = z
  .strictObject({
    planId: idString,
    billingCycle: cycle.optional(), // omitted = keep the tenant's current cycle
    dryRun: z.boolean().default(false),
    expectedAmountPaise: z.number().int().min(1).max(1_000_000_000).optional(),
    reason: optionalReason,
  })
  .superRefine((v, ctx) => {
    if (!v.dryRun && v.expectedAmountPaise == null) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedAmountPaise"],
        message: "Preview first (dryRun) and send the price you confirmed",
      });
    }
  });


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
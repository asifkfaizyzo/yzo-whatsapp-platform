// backend/src/modules/superadmin/plans/sradmin.plans.schema.js (do not remove this comment)


import { z } from "zod";
import {
  ENTITLEMENT_REGISTRY,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from "../../../lib/entitlements/registry.js";


export const PLAN_TYPES = ["REGULAR", "CUSTOM"];
export const PLAN_VISIBILITIES = ["PUBLIC", "HIDDEN"];
export const PLAN_STATUSES = ["ACTIVE", "INACTIVE", "ARCHIVED"];
// INACTIVE is stored and sent as-is; the admin UI shows it as "Deprecated".
export const PLAN_STATUS_LABELS = Object.freeze({
  ACTIVE: "Active",
  INACTIVE: "Deprecated",
  ARCHIVED: "Archived",
});


const INT32_MAX = 2147483647;

// Prices travel as INTEGER PAISE (the frontend divides by 100 for display).
// Postgres Int is 32-bit; 1,000,000,000 paise = 1 crore rupees, well inside it.
const MAX_PRICE_PAISE = 1_000_000_000;
// Razorpay cannot charge less than 1 rupee.
const MIN_CHARGE_PAISE = 100;


/**
 * Which STRING_ARRAY entitlements are restricted to a code-defined catalog.
 * Any new STRING_ARRAY registry key MUST be mapped here (or boot fails — see below).
 */
export const ENTITLEMENT_CATALOGS = Object.freeze({
  allowedIntegrations: INTEGRATION_CATALOG,
  allowedChannels: CHANNEL_CATALOG,
});


/**
 * Builds a strict zod schema straight from the registry.
 * - Unknown keys are rejected (typos can't silently pass).
 * - Every key is optional (absent key => registry default at resolve time).
 * - INT: integer, -1 (unlimited) .. INT32_MAX
 */
function buildEntitlementsSchema() {
  const shape = {};


  for (const [key, meta] of Object.entries(ENTITLEMENT_REGISTRY)) {
    if (meta.type === "INT") {
      shape[key] = z.number().int().min(-1).max(INT32_MAX).optional();
    } else if (meta.type === "BOOLEAN") {
      shape[key] = z.boolean().optional();
    } else if (meta.type === "STRING_ARRAY") {
      const catalog = ENTITLEMENT_CATALOGS[key];
      if (!catalog) {
        throw new Error(
          `[plans.schema] STRING_ARRAY entitlement '${key}' has no catalog mapping in ENTITLEMENT_CATALOGS`
        );
      }
      shape[key] = z
        .array(z.enum([...catalog]))
        .transform((arr) => [...new Set(arr)].sort())
        .optional();
    } else {
      throw new Error(`[plans.schema] Unsupported entitlement type '${meta.type}' for '${key}'`);
    }
  }


  return z.object(shape).strict();
}


export const entitlementsSchema = buildEntitlementsSchema();


// ── Field primitives ──
// Integer paise. 0 is allowed here (CUSTOM plans may be free); the REGULAR/PROMO
// "monthlyPrice > 0" rule is enforced in the service.
const pricePaise = z
  .number()
  .int()
  .min(0)
  .max(MAX_PRICE_PAISE)
  .refine((v) => v === 0 || v >= MIN_CHARGE_PAISE, {
    message: "Minimum non-zero price is 100 paise (1 rupee)",
  });


const isoDate = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));


const planFields = {
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(2000).nullable(),
  isPromo: z.boolean().default(false),
  visibility: z.enum(PLAN_VISIBILITIES),
  sortOrder: z.number().int().min(0).max(100000),
  badgeText: z.string().trim().min(1).max(40).nullable(),
  monthlyPrice: pricePaise,
  quarterlyPrice: pricePaise.nullable(),
  annualPrice: pricePaise.nullable(),
  originalPrice: pricePaise.nullable(),
  offerValidUntil: isoDate.nullable(),
  hasTrial: z.boolean(),
  trialDays: z.number().int().min(1).max(365),
  entitlements: entitlementsSchema,
  allowedAddOnIds: z.array(z.string().trim().min(1)).optional(),
};


// ── Create ──
// planType is only settable here (immutable afterwards).
// New plans are always created ACTIVE; status changes go through toggle-status / archive.
export const createPlanSchema = z
  .object({
    name: planFields.name,
    planType: z.enum(PLAN_TYPES).optional(),
    isPromo: planFields.isPromo.optional(),
    monthlyPrice: planFields.monthlyPrice,
    description: planFields.description.optional(),
    visibility: planFields.visibility.optional(),
    sortOrder: planFields.sortOrder.optional(),
    badgeText: planFields.badgeText.optional(),
    quarterlyPrice: planFields.quarterlyPrice.optional(),
    annualPrice: planFields.annualPrice.optional(),
    originalPrice: planFields.originalPrice.optional(),
    offerValidUntil: planFields.offerValidUntil.optional(),
    hasTrial: planFields.hasTrial.optional(),
    trialDays: planFields.trialDays.optional(),
    entitlements: planFields.entitlements.optional(),
    allowedAddOnIds: planFields.allowedAddOnIds,
  })
  .strict();


// ── Update (PUT with partial body; planType/customTenantId rejected by .strict()) ──
export const updatePlanSchema = z
  .object(
    Object.fromEntries(
      Object.entries(planFields).map(([key, schema]) => [key, schema.optional()])
    )
  )
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field is required",
  });


export const reorderPlansSchema = z
  .object({
    orderedIds: z.array(z.string().trim().min(1)).min(1).max(500),
  })
  .strict()
  .refine((obj) => new Set(obj.orderedIds).size === obj.orderedIds.length, {
    message: "orderedIds must not contain duplicates",
  });


export const archivePlanSchema = z.strictObject({
  reason: z.string().trim().min(3).max(500).optional(),
});


export const idParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});


// ARCHIVED plans are hidden from the default list. Pass status=ARCHIVED or includeArchived=true to see them.
export const listPlansQuerySchema = z.strictObject({
  status: z.enum(PLAN_STATUSES).optional(),
  planType: z.enum(PLAN_TYPES).optional(),
  visibility: z.enum(PLAN_VISIBILITIES).optional(),
  isPromo: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  search: z.string().trim().max(100).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});



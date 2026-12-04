// backend/src/modules/superadmin/addons/sradmin.addons.schema.js (do not remove this comment)
import { z } from "zod";

export const ADDON_TYPES = ["RECURRING", "ONE_TIME_TOPUP"];
export const RECURRING_CYCLES = ["MONTHLY", "QUARTERLY", "ANNUAL"];
export const ADDON_BILLING_CYCLES = [...RECURRING_CYCLES, "ONE_TIME"];

// Integer paise. Razorpay cannot charge below ₹1.
const priceSchema = z
  .number()
  .int("Price must be a whole number of paise")
  .min(100, "Minimum price is ₹1 (100 paise)")
  .max(1_000_000_000, "Price is too large");

const keySchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(50)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Key must be a lowercase slug (letters, digits, single hyphens)",
  );

const nameSchema = z.string().trim().min(2).max(60);
const descriptionSchema = z.string().trim().max(2000);
const entitlementKeySchema = z.string().trim().min(1).max(60);

// Shape only; semantic validation against the registry happens in the service.
const entitlementValueSchema = z.union([
  z.boolean(),
  z.number(),
  z.array(z.string().trim().min(1)).max(50),
]);

export const createAddOnSchema = z.strictObject({
  name: nameSchema,
  key: keySchema,
  description: descriptionSchema.optional(),
  type: z.enum(ADDON_TYPES),
  billingCycle: z.enum(ADDON_BILLING_CYCLES).optional(),
  price: priceSchema,
  entitlementKey: entitlementKeySchema,
  entitlementValue: entitlementValueSchema,
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  planIds: z.array(z.string().trim().min(1)).optional(),
});

// key, type, isActive and sortOrder are NOT updatable here (immutable / dedicated endpoints).
export const updateAddOnSchema = z
  .strictObject({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    billingCycle: z.enum(RECURRING_CYCLES).optional(),
    price: priceSchema.optional(),
    entitlementKey: entitlementKeySchema.optional(),
    entitlementValue: entitlementValueSchema.optional(),
    planIds: z.array(z.string().trim().min(1)).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "At least one field is required",
  });

export const reorderAddOnsSchema = z
  .strictObject({
    orderedIds: z.array(z.string().min(1)).min(1).max(500),
  })
  .refine((o) => new Set(o.orderedIds).size === o.orderedIds.length, {
    message: "orderedIds must not contain duplicates",
  });

export const addOnIdParamSchema = z.strictObject({
  id: z.string().trim().min(1).max(64),
});

export const listAddOnsQuerySchema = z.strictObject({
  type: z.enum(ADDON_TYPES).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  search: z.string().trim().max(100).optional(),
});
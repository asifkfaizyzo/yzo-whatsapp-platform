// backend/src/modules/superadmin/tenant/sradmin.tenant.schema.js (do not remove this comment)

import { z } from "zod";
import {
  AuthError,
  ONBOARDING,
  ACCOUNT,
  SUBSCRIPTION,
  AUTOPAY,
  PLAN_SOURCE,
} from "../../../lib/access/index.js";

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------

// Throws AuthError(422, INVALID_ARGUMENT) with per-field details.
export const parseOrThrow = (schema, data) => {
  const result = schema.safeParse(data);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
  const summary = details
    .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
    .join("; ");

  throw new AuthError(summary || "Invalid request", 422, "INVALID_ARGUMENT", details);
};

// Query strings: treat "" / null as "not provided".
const stripEmpty = (input) => {
  if (!input || typeof input !== "object") return input;
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === "" || value === null || value === undefined) continue;
    out[key] = value;
  }
  return out;
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const dateText = (label, { endOfDay = false } = {}) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const date = new Date(
        endOfDay && DATE_ONLY.test(value) ? `${value}T23:59:59.999Z` : value,
      );
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} is not a valid date` });
        return z.NEVER;
      }
      return date;
    });

const flag = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const enumOf = (map) => z.enum(Object.values(map));

// ---------------------------------------------------------------
// Params
// ---------------------------------------------------------------
export const tenantIdParamSchema = z.strictObject({
  id: z.string().cuid("Invalid tenant ID"),
});

// ---------------------------------------------------------------
// List query (strict: unknown params are rejected)
// ---------------------------------------------------------------
export const listTenantsQuerySchema = z.preprocess(
  stripEmpty,
  z
    .strictObject({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),

      onboarding: enumOf(ONBOARDING).optional(),
      account: enumOf(ACCOUNT).optional(),
      subscription: z
        .enum([...Object.values(SUBSCRIPTION), "GRACE_PERIOD", "GRACE"])
        .transform((v) => (v === "GRACE_PERIOD" ? "GRACE" : v))
        .optional(),
      autopay: enumOf(AUTOPAY).optional(),

      planId: z.string().cuid("Invalid plan ID").optional(),
      planSource: enumOf(PLAN_SOURCE).optional(),

      createdFrom: dateText("createdFrom").optional(),
      createdTo: dateText("createdTo", { endOfDay: true }).optional(),

      neverLoggedIn: flag.optional(),
      expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),

      sortBy: z.enum(["createdAt", "lastLoginAt", "tenantName"]).default("createdAt"),
      sortOrder: z.enum(["asc", "desc"]).default("desc"),
    })
    .refine(
      (q) => !q.createdFrom || !q.createdTo || q.createdFrom <= q.createdTo,
      { message: "createdFrom must be on or before createdTo", path: ["createdFrom"] },
    ),
);
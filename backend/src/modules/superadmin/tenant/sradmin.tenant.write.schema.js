// backend/src/modules/superadmin/tenant/sradmin.tenant.write.schema.js (do not remove this comment)
import { z } from "zod";
import { emailRule, passwordRule } from "../../auth/auth.schema.js";
import { assignPlanSchema } from "../subscriptions/sradmin.subscriptions.schema.js";

export const createTenantBodySchema = z
  .strictObject({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(
        /^[a-z0-9_]{4,25}$/,
        "Username must be 4 to 25 characters and contain only lowercase letters, numbers, and underscores",
      ),

    email: emailRule.transform((e) => e.toLowerCase().trim()),
    tenantName: z
      .string()
      .trim()
      .min(2, "Company/tenant name must be at least 2 characters")
      .max(120, "Company/tenant name must be 120 characters or fewer"),
    firstName: z
      .string()
      .trim()
      .min(2, "First name must be at least 2 characters")
      .max(60, "First name must be 60 characters or fewer"),
    lastName: z
      .string()
      .trim()
      .min(2, "Last name must be at least 2 characters when provided")
      .max(60, "Last name must be 60 characters or fewer")
      .optional(),
    phone: z
      .string()
      .trim()
      .min(1, "Phone number is required")
      .max(30, "Phone number must be 30 characters or fewer"),
    country: z
      .string()
      .trim()
      .min(1, "Country is required")
      .max(60, "Country must be 60 characters or fewer"),
    timezone: z.string().trim().max(60).optional().nullable(),
    industry: z.string().trim().max(60).optional().nullable(),
    companySize: z.string().trim().max(30).optional().nullable(),
    websiteUrl: z.string().trim().max(255).optional().nullable(),
    address: z.string().trim().max(255).optional().nullable(),
    useCase: z.string().trim().max(120).optional().nullable(),
    passwordMode: z.enum(["TYPE", "GENERATE"]).default("GENERATE"),
    password: z
      .string()
      .optional()
      .transform((p) => (p === "" ? undefined : p)),
    sendWelcomeEmail: z.boolean().default(true),
    // Optional. Same three modes and rules as POST /subscriptions/:tenantId/assign-plan.
    planAssignment: assignPlanSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.passwordMode === "TYPE") {
      if (!val.password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["password"],
          message: "A password must be provided when passwordMode is TYPE",
        });
        return;
      }
      const parsed = passwordRule.safeParse(val.password);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({ ...issue, path: ["password"] });
        }
      }
    } else if (val.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "Do not provide a password when passwordMode is GENERATE",
      });
    }
  });

export const regenerateTempPasswordBodySchema = z
  .strictObject({
    passwordMode: z.enum(["TYPE", "GENERATE"]).default("GENERATE"),
    password: z
      .string()
      .optional()
      .transform((p) => (p === "" ? undefined : p)),
    sendEmail: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.passwordMode === "TYPE") {
      if (!val.password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["password"],
          message: "A password must be provided when passwordMode is TYPE",
        });
        return;
      }
      const parsed = passwordRule.safeParse(val.password);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({ ...issue, path: ["password"] });
        }
      }
    } else if (val.password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "Do not provide a password when passwordMode is GENERATE",
      });
    }
  });

/**
 * Strict SuperAdmin Edit schema ([D23]).
 * Status, isActive, onboardingStep, username, email, planId are forbidden.
 */
export const updateTenantBodySchema = z
  .strictObject({
    tenantName: z
      .string()
      .trim()
      .min(2, "Tenant name must be at least 2 characters")
      .max(120, "Tenant name must be 120 characters or fewer")
      .optional(),
    firstName: z.string().trim().max(60).optional().nullable(),
    lastName: z.string().trim().max(60).optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    address: z.string().trim().max(255).optional().nullable(),
    websiteUrl: z.string().trim().max(255).optional().nullable(),
    industry: z.string().trim().max(60).optional().nullable(),
    companySize: z.string().trim().max(30).optional().nullable(),
    country: z.string().trim().max(60).optional().nullable(),
    useCase: z.string().trim().max(120).optional().nullable(),
    timezone: z.string().trim().max(60).optional().nullable(),
    logo: z.string().trim().max(255).optional().nullable(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one valid field must be provided for update",
  });

/**
 * SuperAdmin Delete schema requiring typed confirmation ([D31]).
 */
export const deleteTenantBodySchema = z.strictObject({
  confirmName: z
    .string()
    .trim()
    .min(1, "Please type the tenant name to confirm deletion"),
});

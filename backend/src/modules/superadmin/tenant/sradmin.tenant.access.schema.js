// backend/src/modules/superadmin/tenant/sradmin.tenant.access.schema.js (do not remove this comment)
import { z } from "zod";

export const blockTenantBodySchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .min(5, "Please give a block reason (at least 5 characters)")
    .max(500, "Block reason must be 500 characters or fewer"),
});

// Unblock takes no fields; strict so a typo'd field is not silently ignored.
export const emptyBodySchema = z.strictObject({});

export const agentIdParamSchema = z.strictObject({
  id: z.string().trim().min(1, "Invalid agent ID").max(64, "Invalid agent ID"),
});

// Force logout is one person at a time: no agentId = the owner, agentId = that agent.
export const forceLogoutBodySchema = z.strictObject({
  agentId: z.string().trim().min(1, "Invalid agent ID").max(64, "Invalid agent ID").optional(),
  reason: z.string().trim().max(500, "Reason must be 500 characters or fewer").optional(),
});
// backend/src/modules/tenant/billing/tenant.billing.schema.js (do not remove this comment)
import { z } from "zod";

export const cancelSubscriptionSchema = z.object({
  reason: z.string().trim().max(500).optional(),
  immediate: z.boolean().optional().default(false),
});

export const invoiceIdParamSchema = z.object({
  invoiceId: z.string().trim().min(1, "Invoice ID is required"),
});

export const paymentIdParamSchema = z.object({
  paymentId: z.string().trim().min(1, "Payment ID is required"),
});

export const listInvoicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(["paid", "failed", "refunded"]).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

export const listPaymentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z
    .enum([
      "CREATED",
      "PENDING",
      "AUTHORIZED",
      "CAPTURED",
      "FAILED",
      "REFUNDED",
      "PARTIALLY_REFUNDED",
      "CANCELLED",
    ])
    .optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});
// backend/src/modules/tenant/plans/tenant.plans.schema.js (do not remove this comment)
import { z } from "zod";

export const planIdParamSchema = z.object({
  id: z.string().trim().min(1, "Plan ID is required"),
});

export const startTrialSchema = z.object({
  planId: z.string().trim().min(1, "planId is required"),
});

export const createPlanOrderSchema = z.object({
  planId: z.string().trim().min(1, "planId is required"),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]).default("MONTHLY"),
});

export const verifyPlanOrderSchema = z.object({
  razorpay_order_id: z.string().trim().min(1, "razorpay_order_id is required"),
  razorpay_payment_id: z.string().trim().min(1, "razorpay_payment_id is required"),
  razorpay_signature: z.string().trim().min(1, "razorpay_signature is required"),
});

export const createPlanSubscriptionSchema = z.object({
  planId: z.string().trim().min(1, "planId is required"),
  billingCycle: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL"]).default("MONTHLY"),
});

export const verifyPlanSubscriptionSchema = z.object({
  razorpay_payment_id: z.string().trim().min(1, "razorpay_payment_id is required"),
  razorpay_subscription_id: z.string().trim().min(1, "razorpay_subscription_id is required"),
  razorpay_signature: z.string().trim().min(1, "razorpay_signature is required"),
});
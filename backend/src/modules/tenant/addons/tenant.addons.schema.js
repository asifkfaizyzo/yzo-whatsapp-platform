// backend/src/modules/tenant/addons/tenant.addons.schema.js (do not remove this comment)
import { z } from "zod";

export const addOnIdParamSchema = z.object({
  id: z.string().trim().min(1, "Add-on id is required"),
});

export const purchaseAddOnSchema = z.object({
  addOnId: z.string().trim().min(1, "Add-on id is required"),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  autoPay: z.boolean().default(false),
});

// Same snake_case field names the plans verify endpoints use (Razorpay checkout response).
// Exactly one of order id (one-time) or subscription id (AutoPay) must be present.
export const verifyAddOnPaymentSchema = z
  .object({
    razorpay_payment_id: z.string().trim().min(1, "razorpay_payment_id is required"),
    razorpay_signature: z.string().trim().min(1, "razorpay_signature is required"),
    razorpay_order_id: z.string().trim().min(1).optional(),
    razorpay_subscription_id: z.string().trim().min(1).optional(),
  })
  .refine(
    (d) => Boolean(d.razorpay_order_id) !== Boolean(d.razorpay_subscription_id),
    {
      message: "Provide exactly one of razorpay_order_id or razorpay_subscription_id",
      path: ["razorpay_order_id"],
    },
  );

export const cancelAddOnAutopaySchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
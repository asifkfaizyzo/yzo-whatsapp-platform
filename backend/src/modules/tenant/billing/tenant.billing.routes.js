// backend/src/modules/tenant/billing/tenant.billing.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireTenantBilling } from "../../../middleware/requireTenant.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  cancelSubscriptionSchema,
  invoiceIdParamSchema,
  paymentIdParamSchema,
  listInvoicesQuerySchema,
  listPaymentsQuerySchema,
} from "./tenant.billing.schema.js";
import {
  getBillingOverview,
  getBillingDetails,
  listTenantInvoices,
  listTenantPayments,
  downloadTenantInvoicePdf,
  downloadTenantInvoicePdfByPaymentId,
  cancelSubscription,
  pauseSubscription,
  resumeSubscription,
} from "./tenant.billing.controller.js";

const router = Router();

function validateRequest({ params, query, body }) {
  return (req, _res, next) => {
    if (params) {
      const parsed = params.safeParse(req.params);
      if (!parsed.success) {
        return next(
          new HttpError(
            400,
            parsed.error.issues[0]?.message || "Invalid route parameters",
            "VALIDATION_ERROR",
          ),
        );
      }
      req.params = parsed.data;
    }

    if (query) {
      const parsed = query.safeParse(req.query);
      if (!parsed.success) {
        return next(
          new HttpError(
            400,
            parsed.error.issues[0]?.message || "Invalid query parameters",
            "VALIDATION_ERROR",
          ),
        );
      }
      req.query = parsed.data;
    }

    if (body) {
      const parsed = body.safeParse(req.body ?? {});
      if (!parsed.success) {
        return next(
          new HttpError(
            400,
            parsed.error.issues[0]?.message || "Invalid request body",
            "VALIDATION_ERROR",
          ),
        );
      }
      req.body = parsed.data;
    }

    return next();
  };
}

router.use(authenticate, requireTenantBilling);

router.get("/overview", getBillingOverview);
router.get("/details", getBillingDetails);

router.get(
  "/invoices",
  validateRequest({ query: listInvoicesQuerySchema }),
  listTenantInvoices,
);

router.get(
  "/payments",
  validateRequest({ query: listPaymentsQuerySchema }),
  listTenantPayments,
);

router.get(
  "/invoices/:invoiceId/download",
  validateRequest({ params: invoiceIdParamSchema }),
  downloadTenantInvoicePdf,
);

router.get(
  "/payments/:paymentId/invoice",
  validateRequest({ params: paymentIdParamSchema }),
  downloadTenantInvoicePdfByPaymentId,
);

// Autopay cycle-end cancellation (and legacy /cancel alias)
router.post(
  "/cancel-autopay",
  validateRequest({ body: cancelSubscriptionSchema }),
  cancelSubscription,
);
router.post(
  "/cancel",
  validateRequest({ body: cancelSubscriptionSchema }),
  cancelSubscription,
);

router.post("/pause", pauseSubscription);
router.post("/resume", resumeSubscription);

export default router;
// backend/src/modules/tenant/addons/tenant.addons.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireTenant, requireTenantBilling } from "../../../middleware/requireTenant.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  addOnIdParamSchema,
  purchaseAddOnSchema,
  verifyAddOnPaymentSchema,
  cancelAddOnAutopaySchema,
} from "./tenant.addons.schema.js";
import {
  listAvailableAddOns,
  listMyAddOns,
  purchaseAddOn,
  verifyAddOnPayment,
  cancelAddOnAutopay,
  pauseAddOnAutopay,
  resumeAddOnAutopay,
} from "./tenant.addons.controller.js";


const router = Router();


function validateRequest({ params, body }) {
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


router.use(authenticate);

// Per-route access class. The guard runs before validation.
//   requireTenantBilling (BILLING_ALLOWED): reads, confirming money already paid, stopping charges.
//   requireTenant (FULL_APP): spending money or restarting charges.
router.get("/available", requireTenantBilling, listAvailableAddOns);
router.get("/mine", requireTenantBilling, listMyAddOns);

router.post(
  "/purchase",
  requireTenant,
  validateRequest({ body: purchaseAddOnSchema }),
  purchaseAddOn,
);
router.post(
  "/verify",
  requireTenantBilling,
  validateRequest({ body: verifyAddOnPaymentSchema }),
  verifyAddOnPayment,
);

router.post(
  "/:id/cancel-autopay",
  requireTenantBilling,
  validateRequest({ params: addOnIdParamSchema, body: cancelAddOnAutopaySchema }),
  cancelAddOnAutopay,
);
router.post(
  "/:id/pause",
  requireTenantBilling,
  validateRequest({ params: addOnIdParamSchema }),
  pauseAddOnAutopay,
);
router.post(
  "/:id/resume",
  requireTenant,
  validateRequest({ params: addOnIdParamSchema }),
  resumeAddOnAutopay,
);


export default router;
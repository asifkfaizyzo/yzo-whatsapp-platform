// backend/src/modules/tenant/addons/tenant.addons.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireTenantBilling } from "../../../middleware/requireTenant.js";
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

router.use(authenticate, requireTenantBilling);

router.get("/available", listAvailableAddOns);
router.get("/mine", listMyAddOns);

router.post("/purchase", validateRequest({ body: purchaseAddOnSchema }), purchaseAddOn);
router.post("/verify", validateRequest({ body: verifyAddOnPaymentSchema }), verifyAddOnPayment);

router.post(
  "/:id/cancel-autopay",
  validateRequest({ params: addOnIdParamSchema, body: cancelAddOnAutopaySchema }),
  cancelAddOnAutopay,
);
router.post("/:id/pause", validateRequest({ params: addOnIdParamSchema }), pauseAddOnAutopay);
router.post("/:id/resume", validateRequest({ params: addOnIdParamSchema }), resumeAddOnAutopay);

export default router;
// backend/src/modules/tenant/plans/tenant.plans.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireTenantBilling } from "../../../middleware/requireTenant.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  publicPlanParamSchema,
  startTrialSchema,
  schedulePlanChangeSchema,
  createPlanOrderSchema,
  verifyPlanOrderSchema,
  createPlanSubscriptionSchema,
  verifyPlanSubscriptionSchema,
} from "./tenant.plans.schema.js";
import {
  listPublicPlans,
  getPublicPlanById,
  listTenantPlans,
  startTrial,
  schedulePlanChange,
  clearScheduledPlanChange,
  createPlanOrder,
  verifyPlanOrder,
  createPlanSubscription,
  verifyPlanSubscription,
} from "./tenant.plans.controller.js";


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
            "VALIDATION_ERROR"
          )
        );
      }
      Object.assign(req.params, parsed.data);
    }


    if (body) {
      const parsed = body.safeParse(req.body ?? {});
      if (!parsed.success) {
        return next(
          new HttpError(
            400,
            parsed.error.issues[0]?.message || "Invalid request body",
            "VALIDATION_ERROR"
          )
        );
      }
      req.body = parsed.data;
    }


    return next();
  };
}


// Public catalog (no auth)
router.get("/public", listPublicPlans);
router.get(
  "/public/:id",
  validateRequest({ params: publicPlanParamSchema }),
  getPublicPlanById
);


// Authenticated owner routes: BILLING_ALLOWED.
// An owner with no plan or an expired plan can reach these.
// Agents never can (plain 403, [D16]).
router.get("/", authenticate, requireTenantBilling, listTenantPlans);


router.post(
  "/start-trial",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: startTrialSchema }),
  startTrial
);


router.post(
  "/schedule-change",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: schedulePlanChangeSchema }),
  schedulePlanChange
);


router.delete(
  "/schedule-change",
  authenticate,
  requireTenantBilling,
  clearScheduledPlanChange
);


// One-time order checkout (plan + optional bundled add-ons)
router.post(
  "/create-order",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: createPlanOrderSchema }),
  createPlanOrder
);


router.post(
  "/verify-order",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: verifyPlanOrderSchema }),
  verifyPlanOrder
);


// Recurring autopay subscription checkout
router.post(
  "/create-subscription",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: createPlanSubscriptionSchema }),
  createPlanSubscription
);


router.post(
  "/verify-subscription",
  authenticate,
  requireTenantBilling,
  validateRequest({ body: verifyPlanSubscriptionSchema }),
  verifyPlanSubscription
);


export default router;
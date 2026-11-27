// backend/src/modules/tenant/plans/tenant.plans.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireTenantBilling } from "../../../middleware/requireTenant.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import {
  planIdParamSchema,
  startTrialSchema,
  createPlanOrderSchema,
  verifyPlanOrderSchema,
  createPlanSubscriptionSchema,
  verifyPlanSubscriptionSchema,
} from "./tenant.plans.schema.js";
import {
  listPublicPlans,
  getPublicPlanById,
  listTenantPlans,
  getCurrentSubscriptionSummary,
  startTrial,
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

// ── Public Routes (No auth required) ──
router.get("/public", listPublicPlans);
router.get("/public/:id", validateRequest({ params: planIdParamSchema }), getPublicPlanById);

// ── Authenticated Tenant Routes ──
router.use(authenticate, requireTenantBilling);

router.get("/", listTenantPlans);
router.get("/current", getCurrentSubscriptionSummary);

router.post("/start-trial", validateRequest({ body: startTrialSchema }), startTrial);

router.post("/create-order", validateRequest({ body: createPlanOrderSchema }), createPlanOrder);
router.post("/verify-order", validateRequest({ body: verifyPlanOrderSchema }), verifyPlanOrder);

router.post("/create-subscription", validateRequest({ body: createPlanSubscriptionSchema }), createPlanSubscription);
router.post("/verify-subscription", validateRequest({ body: verifyPlanSubscriptionSchema }), verifyPlanSubscription);

export default router;
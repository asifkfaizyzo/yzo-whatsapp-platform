// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireSRAdmin } from "../../../middleware/requireSRAdmin.js";
import {
  listSubscriptions,
  getSubscription,
  assignPlan,
  extendSubscription,
  updateGrace,
  blockSubscription,
  unblockSubscription,
  migratePlan,
  updateLimits,
  grantAddOn,
  revokeAddOn,
  clearPendingPlan,
} from "./sradmin.subscriptions.controller.js";


const router = Router();


router.use(authenticate, requireSRAdmin);


router.get("/", listSubscriptions);
router.get("/:tenantId", getSubscription);


router.post("/:tenantId/assign-plan", assignPlan);
router.delete("/:tenantId/pending-plan", clearPendingPlan);
router.post("/:tenantId/extend", extendSubscription);
router.put("/:tenantId/grace", updateGrace);
router.post("/:tenantId/block", blockSubscription);
router.post("/:tenantId/unblock", unblockSubscription);
router.post("/:tenantId/migrate-plan", migratePlan);
router.put("/:tenantId/limits", updateLimits);


router.post("/:tenantId/addons/grant", grantAddOn);
router.post("/:tenantId/addons/:tenantAddOnId/revoke", revokeAddOn);


export default router;

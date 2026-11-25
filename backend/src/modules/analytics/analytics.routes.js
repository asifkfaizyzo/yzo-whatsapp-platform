// backend/src/modules/analytics/analytics.routes.js (do not remove this comment)


import express from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireTenantOrUser } from "../../middleware/requireTenantOrUser.js";
import {
  getOverview,
  getFunnel,
  getTraffic,
  getCampaigns,
  getAgents,
  getFilters,
  exportData,
} from "./analytics.controller.js";


const router = express.Router();


// requireTenantOrUser is a FULL_APP guard: it enforces block, expiry and deactivation
router.use(authenticate, requireTenantOrUser);


router.get("/overview", getOverview);
router.get("/funnel", getFunnel);
router.get("/traffic", getTraffic);
router.get("/campaigns", getCampaigns);
router.get("/agents", getAgents);
router.get("/filters", getFilters);
router.get("/export", exportData);


export default router;
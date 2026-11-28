// backend/src/modules/enterprise-leads/enterpriseLead.routes.js (do not remove this comment)
import { Router } from "express";
import {
  submitEnterpriseLead,
  getMyEnterpriseLead,
  resetEnterpriseLead,
} from "./enterpriseLead.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import { requireOnboarding } from "../../middleware/requireOnboarding.js";

const router = Router();

// Owner mid-setup only (SETUP route class). Validation is Zod, in the controller.
router.get("/", authenticate, requireOnboarding, getMyEnterpriseLead);
router.post("/", authenticate, requireOnboarding, submitEnterpriseLead);
router.post("/reset", authenticate, requireOnboarding, resetEnterpriseLead);

export default router;
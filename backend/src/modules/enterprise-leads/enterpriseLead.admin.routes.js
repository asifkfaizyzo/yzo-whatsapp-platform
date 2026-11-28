// backend/src/modules/enterprise-leads/enterpriseLead.admin.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { requireSRAdmin } from "../../middleware/requireSRAdmin.js";
import {
  getLeads,
  getLead,
  updateStatus,
  updateNotes,
  activateTenant,
} from "./enterpriseLead.controller.js";

const router = Router();

// Every lead route is SuperAdmin only.
router.use(authenticate, requireSRAdmin);

router.get("/", getLeads);
router.get("/:id", getLead);
router.patch("/:id/status", updateStatus);
router.patch("/:id/notes", updateNotes);
router.post("/:id/activate", activateTenant);

export default router;
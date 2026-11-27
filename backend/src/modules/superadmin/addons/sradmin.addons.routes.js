// backend/src/modules/superadmin/addons/sradmin.addons.routes.js (do not remove this comment)
import express from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireSRAdmin } from "../../../middleware/requireSRAdmin.js";
import {
  listAddOns,
  getAddOn,
  createAddOn,
  updateAddOn,
  toggleAddOnStatus,
  reorderAddOns,
  deleteAddOn,
} from "./sradmin.addons.controller.js";

const router = express.Router();

router.use(authenticate, requireSRAdmin);

// Static paths BEFORE "/:id"
router.patch("/reorder", reorderAddOns);

router.get("/", listAddOns);
router.post("/", createAddOn);

router.get("/:id", getAddOn);
router.put("/:id", updateAddOn);
router.delete("/:id", deleteAddOn);
router.patch("/:id/toggle-status", toggleAddOnStatus);

export default router;
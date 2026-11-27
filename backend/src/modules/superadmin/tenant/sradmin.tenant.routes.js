// backend/src/modules/superadmin/tenant/sradmin.tenant.routes.js (do not remove this comment)
import { Router } from "express";
import { authenticate } from "../../../middleware/authenticate.js";
import { requireSRAdmin } from "../../../middleware/requireSRAdmin.js";
import { apiLimiter } from "../../../middleware/rateLimiter.js";
import {
  listTenants,
  getTenantStats,
  getTenantById,
} from "./sradmin.tenant.controller.js";
import {
  createTenant,
  revealTempPassword,
  regenerateTempPassword,
  updateTenant,
  deleteTenant,
} from "./sradmin.tenant.write.controller.js";
import {
  blockTenant,
  unblockTenant,
  deactivateAgent,
  reactivateAgent,
  forceLogout,
  listSessions,
} from "./sradmin.tenant.access.controller.js";

const router = Router();
router.use(authenticate, requireSRAdmin, apiLimiter);

// Read API (B4a) — order matters: /stats before /:id
router.get("/", listTenants);
router.get("/stats", getTenantStats);
router.get("/:id", getTenantById);

// Create + credentials (B4b-1)
router.post("/", createTenant);
router.post("/:id/temp-password/reveal", revealTempPassword);
router.post("/:id/temp-password/regenerate", regenerateTempPassword);

// Strict Profile Edit (B4d)
router.put("/:id", updateTenant);

// Account block / unblock (B4c)
router.patch("/:id/block", blockTenant);
router.patch("/:id/unblock", unblockTenant);

// Sessions (B7): live sessions of the owner and agents, and per-person force logout
router.get("/:id/sessions", listSessions);
router.post("/:id/force-logout", forceLogout);


// Delete pipeline (B4d)
router.delete("/:id", deleteTenant);

// Agents, admin side (B4c)
router.patch("/users/:id/deactivate", deactivateAgent);
router.patch("/users/:id/reactivate", reactivateAgent);

export default router;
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
  isUsernameAvailable,
  generateSuggestions,
} from "../../../utils/username.js";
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

// Read API (B4a) — order matters: /stats, /check-username, /suggest-username before /:id
router.get("/", listTenants);
router.get("/stats", getTenantStats);

// Uniqueness verification and suggestion engine for SuperAdmin provisioning
router.get("/check-username", async (req, res, next) => {
  try {
    const { username } = req.query;
    if (!username || typeof username !== "string") {
      return res.status(400).json({
        success: false,
        message: "Username query parameter is required.",
      });
    }
    const clean = username.trim().toLowerCase();
    const available = await isUsernameAvailable(clean);
    return res.status(200).json({
      success: true,
      data: { available: Boolean(available), username: clean },
      message: available
        ? "Username is available"
        : "Username is already taken",
    });
  } catch (err) {
    next(err);
  }
});

router.get("/suggest-username", async (req, res, next) => {
  try {
    const { firstName, lastName, email } = req.query;
    const suggestions = await generateSuggestions({
      firstName: typeof firstName === "string" ? firstName : "",
      lastName: typeof lastName === "string" ? lastName : "",
      email: typeof email === "string" ? email : "",
    });
    return res.status(200).json({
      success: true,
      data: { suggestions },
      message: "Username suggestions generated",
    });
  } catch (err) {
    next(err);
  }
});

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

// backend/src/modules/users/user.routes.js (do not remove this comment)
//backend\src\modules\users\user.routes.js
import express from "express";
import * as userController from "./user.controller.js";
import { authenticate } from "../../middleware/authenticate.js";
import {
  requireUser,
  requireUserPasswordChange,
} from "../../middleware/requireUser.js";
import {
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  refreshTokenSchema,
  logoutSchema,
} from "../auth/auth.schema.js";
import validate from "../../middleware/validate.js";


const router = express.Router();


// Route classes (see middleware/access.guard.js):
//   requireUserPasswordChange = AUTH_ONLY + allowed during a forced password change.
//       Open to every agent that can log in (including an EXPIRED tenant's agents).
//   requireUser               = FULL_APP. Blocked with ACCOUNT_NOT_OPERATIONAL when the
//       tenant is EXPIRED, and with PASSWORD_CHANGE_REQUIRED during a forced change.


// ═════════════════════════════════════════
// AUTH ROUTES (public)
// ═════════════════════════════════════════
router.post("/login-user", validate(loginSchema), userController.loginUser);
router.post("/logout-user", validate(logoutSchema), userController.logoutUser);
router.post(
  "/refresh-user-access",
  validate(refreshTokenSchema),
  userController.refreshUserAccessToken,
);
router.post(
  "/forgot-usr-password",
  validate(forgotPasswordSchema),
  userController.forgotPasswordUser,
);
router.post(
  "/reset-usr-password",
  validate(resetPasswordSchema),
  userController.resetPasswordUser,
);


// ═════════════════════════════════════════
// USER PROFILE ROUTES (minimal: reachable when the tenant is EXPIRED
// and during a forced password change)
// ═════════════════════════════════════════
router.get("/me", authenticate, requireUserPasswordChange, userController.getUserProfile);
router.put(
  "/change-password",
  authenticate,
  requireUserPasswordChange,
  userController.updateUserPassword,
);


// ═════════════════════════════════════════
// CONTACTS (full app)
// ═════════════════════════════════════════
router.get(
  "/my-assigned-contacts",
  authenticate, requireUser,
  userController.getMyAssignedContacts,
);


// ═════════════════════════════════════════
// AGENT AVAILABILITY (full app)
// ═════════════════════════════════════════
router.patch("/availability", authenticate, requireUser, userController.updateAvailability);


// ═════════════════════════════════════════
// DASHBOARD STATS (full app)
// ═════════════════════════════════════════
router.get("/dashboard-stats", authenticate, requireUser, userController.getDashboardStats);


// ═════════════════════════════════════════
// GLOBAL UNREAD BADGE (full app)
// ═════════════════════════════════════════
router.get("/unread-count", authenticate, requireUser, userController.getUnreadBadgeCount);


// ═════════════════════════════════════════
// PUSH TOKEN
// POST registers a token (full app). DELETE only clears one, so it stays reachable
// when the tenant is EXPIRED and during a forced password change; the mobile logout
// flow calls it, and a failure there must not trap the agent in the app.
// ═════════════════════════════════════════
router.post("/push-token", authenticate, requireUser, userController.registerPushToken);
router.delete(
  "/push-token",
  authenticate,
  requireUserPasswordChange,
  userController.clearPushToken,
);


// ═════════════════════════════════════════
// NOTIFICATION PREFERENCES (full app, agents only; Y7 fix)
// ═════════════════════════════════════════
router.get(
  "/notification-preferences",
  authenticate, requireUser,
  userController.getNotificationPreferences,
);
router.patch(
  "/notification-preferences",
  authenticate, requireUser,
  userController.updateNotificationPreferences,
);


export default router;
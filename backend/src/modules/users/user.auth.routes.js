// backend/src/modules/users/user.auth.routes.js (do not remove this comment)

import { Router } from "express";
import * as ctrl from "./user.auth.controller.js";
import {
  authLimiter,
  resetLimiter,
} from "../../middleware/rateLimiter.js";
import validate from "../../middleware/validate.js";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  googleLoginSchema,
} from "./user.auth.schema.js";

const router = Router();

// All public. The legacy PUT /set-username guard is removed:
// username is mandatory for agents from creation.
router.post("/login", authLimiter, validate(loginSchema), ctrl.login);
router.post("/logout", validate(logoutSchema), ctrl.logout);
router.post("/refresh", validate(refreshSchema), ctrl.refresh);

router.post(
  "/forgot-password",
  resetLimiter,
  validate(forgotPasswordSchema),
  ctrl.forgotPassword,
);
router.post(
  "/reset-password",
  resetLimiter,
  validate(resetPasswordSchema),
  ctrl.resetPassword,
);

router.post(
  "/google-login",
  authLimiter,
  validate(googleLoginSchema),
  ctrl.googleLogin,
);

export default router;

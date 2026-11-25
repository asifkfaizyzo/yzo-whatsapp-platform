// backend/src/modules/tenant/profile/tenant.profile.routes.js (do not remove this comment)
import express from "express";
import * as tenantController from "./tenant.profile.controller.js";
import { authenticate } from "../../../middleware/authenticate.js";
import {
  requireTenant,
  requireTenantPasswordChange,
} from "../../../middleware/requireTenant.js";
import validate from "../../../middleware/validate.js";
import { changePasswordSchema } from "../../auth/auth.schema.js";
import { updateTenantProfileSchema } from "./tenant.profile.schema.js";
import { logoUpload } from "../../../config/upload.logo.js";


const router = express.Router();


// requireTenantPasswordChange = AUTH_ONLY + allowed during a forced password change.
//   /me must work for an EXPIRED owner (the billing screen needs it) and after a
//   page reload during a forced change. change-password is how a forced change ends.
// requireTenant = FULL_APP (needs a trial or paid plan that is operational).
router.get("/me", authenticate, requireTenantPasswordChange, tenantController.getLoggedInTenant);
router.put(
  "/update-profile",
  authenticate, requireTenant,
  validate(updateTenantProfileSchema),
  tenantController.updateTenantProfile,
);
router.put(
  "/change-password",
  authenticate, requireTenantPasswordChange,
  validate(changePasswordSchema),
  tenantController.updateTenantPassword,
);
router.post(
  "/upload-logo",
  authenticate, requireTenant,
  logoUpload.single("logo"),
  tenantController.uploadTenantLogo,
);
router.delete("/delete-logo", authenticate, requireTenant, tenantController.deleteTenantLogo);


export default router;
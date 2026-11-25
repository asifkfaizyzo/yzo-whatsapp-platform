// backend/src/middleware/requireOnboarding.js (do not remove this comment)

/**
 * Onboarding guard for owners who are mid-setup (SETUP route class).
 *
 * Must be used AFTER authenticate. Allows onboardingStatus PENDING or
 * ONBOARDING only; a COMPLETED owner is told to use the dashboard.
 * Unlike requireSetupAccess it has no legacy setup-gate exception.
 *
 * Sets on req: tenant, tenantId, access.
 */

import { error } from "../utils/response.js";
import { ownerGuard } from "./access.guard.js";
import { ROUTE_CLASS } from "../lib/access/access.constants.js";

const setupGuard = ownerGuard(ROUTE_CLASS.SETUP);

export const requireOnboarding = (req, res, next) =>
  setupGuard(req, res, (err) => {
    if (err) return next(err);

    if (req.tenant.onboardingStatus === "COMPLETED") {
      return error(
        res,
        "Onboarding is already complete. Access the dashboard instead.",
        403,
      );
    }

    return next();
  });
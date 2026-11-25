// backend/src/middleware/requireSetupAccess.js (do not remove this comment)

/**
 * Setup access guard (SETUP route class).
 *
 * Must be used AFTER authenticate. Lets an owner reach the onboarding /
 * profile-setup endpoints when:
 *   - onboarding is PENDING or ONBOARDING (normal flow), or
 *   - onboarding is COMPLETED but required profile fields are missing
 *     (the legacy setup gate), in any state that can still log in.
 *
 * A forced password change blocks these routes (PASSWORD_CHANGE_REQUIRED).
 * Blocked and deleted accounts are refused by evaluateAccess.
 *
 * Sets on req: tenant (includes the password hash, for getSetupStatus),
 * tenantId, access.
 */

import { error } from "../utils/response.js";
import { ROUTE_CLASS, ACCESS_CODES } from "../lib/access/access.constants.js";
import { checkRoute } from "../lib/access/evaluateAccess.js";
import { loadOwner, denyAccess, invalidSession } from "./access.guard.js";
import { getSetupStatus } from "../modules/tenant/auth/tenant.setup.service.js";

export const requireSetupAccess = async (req, res, next) => {
  if (req.actorType !== "TENANT") {
    return error(res, "Tenant access required", 403);
  }

  try {
    const loaded = await loadOwner(req.actorId, { withPassword: true });
    if (!loaded) return invalidSession(res);

    const { tenant, access } = loaded;

    if (access.passwordChangeOnly) {
      return error(
        res,
        access.message || "You must change your password before continuing.",
        403,
        ACCESS_CODES.PASSWORD_CHANGE_REQUIRED,
      );
    }

    if (tenant.onboardingStatus === "COMPLETED" && access.canLogin) {
      // Legacy setup gate: only while required fields are still missing.
      if (!getSetupStatus(tenant).required) {
        return error(
          res,
          "Onboarding is already complete. Access the dashboard instead.",
          403,
        );
      }
    } else {
      const verdict = checkRoute(access, ROUTE_CLASS.SETUP);
      if (!verdict.allowed) return denyAccess(res, verdict);
    }

    req.tenant = tenant;
    req.tenantId = tenant.id;
    req.access = access;
    return next();
  } catch (err) {
    console.error("[requireSetupAccess] failed:", err);
    return error(res, "Failed to verify access", 500);
  }
};
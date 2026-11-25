// backend/src/middleware/requireUser.js (do not remove this comment)

/**
 * User (agent) role guards.
 *
 * Must be used AFTER authenticate. Same guard, different route class:
 *
 *   requireUser                - FULL_APP (blocked with ACCOUNT_NOT_OPERATIONAL
 *                                when the workspace is expired / not operational)
 *   requireUserMinimal         - AUTH_ONLY (still works on an expired workspace)
 *   requireUserPasswordChange  - AUTH_ONLY, and still usable while a
 *                                password change is forced
 *
 * Agents never get billing or setup routes.
 *
 * Sets on req: user, userId, tenantId, access.
 */

import { agentGuard } from "./access.guard.js";
import { ROUTE_CLASS } from "../lib/access/access.constants.js";

export const requireUser = agentGuard(ROUTE_CLASS.FULL_APP);

export const requireUserMinimal = agentGuard(ROUTE_CLASS.AUTH_ONLY);

export const requireUserPasswordChange = agentGuard(ROUTE_CLASS.AUTH_ONLY, {
  allowPasswordChange: true,
});
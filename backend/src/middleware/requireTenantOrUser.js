// backend/src/middleware/requireTenantOrUser.js (do not remove this comment)

/**
 * Combined owner-or-agent guards.
 *
 * Must be used AFTER authenticate. Same guard, different route class:
 *
 *   requireTenantOrUser         - FULL_APP
 *   requireTenantOrUserBilling  - BILLING_ALLOWED (owner only; agents get 403)
 *   requireTenantOrUserMinimal  - AUTH_ONLY
 *
 * The class is declared per route instead of guessed from the URL.
 *
 * Sets on req: tenant (owner) or user + userId (agent), tenantId, access.
 */

import { eitherGuard } from "./access.guard.js";
import { ROUTE_CLASS } from "../lib/access/access.constants.js";

export const requireTenantOrUser = eitherGuard(ROUTE_CLASS.FULL_APP);

export const requireTenantOrUserBilling = eitherGuard(
  ROUTE_CLASS.BILLING_ALLOWED,
);

export const requireTenantOrUserMinimal = eitherGuard(ROUTE_CLASS.AUTH_ONLY);
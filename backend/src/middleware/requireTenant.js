// backend/src/middleware/requireTenant.js (do not remove this comment)

/**
 * Tenant (owner) role guards.
 *
 * Must be used AFTER authenticate. Each export is the same guard with a
 * different route class; pick the one that matches the route:
 *
 *   requireTenant                - FULL_APP: needs a fully operational account
 *   requireTenantBilling         - BILLING_ALLOWED: plans / billing / checkout
 *   requireTenantMinimal         - AUTH_ONLY: allowed whenever login is allowed
 *   requireTenantPasswordChange  - AUTH_ONLY, and still usable while a
 *                                  password change is forced
 *
 * Sets on req: tenant, tenantId, access.
 */

import { ownerGuard } from "./access.guard.js";
import { ROUTE_CLASS } from "../lib/access/access.constants.js";

export const requireTenant = ownerGuard(ROUTE_CLASS.FULL_APP);

export const requireTenantBilling = ownerGuard(ROUTE_CLASS.BILLING_ALLOWED);

export const requireTenantMinimal = ownerGuard(ROUTE_CLASS.AUTH_ONLY);

export const requireTenantPasswordChange = ownerGuard(ROUTE_CLASS.AUTH_ONLY, {
  allowPasswordChange: true,
});
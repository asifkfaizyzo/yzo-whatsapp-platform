// backend/src/lib/access/tenantMode.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import { evaluateAccess } from "./evaluateAccess.js";
import { SUBSCRIPTION } from "./access.constants.js";

/**
 * One shared answer to "may background work run for this tenant?"
 *   "FULL"       - normal operation
 *   "STORE_ONLY" - subscription EXPIRED: save inbound data only
 *   false        - blocked, deleted, no plan, unfinished signup: do nothing
 *
 * Background work is not a login, so a pending forced password change
 * does not stop it (mustChangePassword is ignored here).
 */

const CACHE_TTL_MS = 5000;
const CACHE_MAX = 2000;
const cache = new Map();

export function modeFromRows(tenant, subscription, now = new Date()) {
  if (!tenant) return false;
  const access = evaluateAccess(
    { ...tenant, mustChangePassword: false },
    subscription || null,
    now,
  );
  if (access.canUseApp) return "FULL";
  if (
    access.state === "BILLING_ONLY" &&
    access.subscriptionState === SUBSCRIPTION.EXPIRED
  ) {
    return "STORE_ONLY";
  }
  return false;
}

export function clearTenantModeCache() {
  cache.clear();
}

/**
 * Loads the tenant and its subscription fresh from the database (cached
 * for 5 seconds). Database errors are NOT swallowed: a job that cannot
 * check access should fail and retry, not run unchecked or vanish.
 */
export async function getTenantMode(tenantId, { fresh = false, now } = {}) {
  if (!tenantId) return false;

  const clock = now || new Date();
  if (!fresh) {
    const hit = cache.get(tenantId);
    if (hit && hit.expires > Date.now()) return hit.mode;
  }

  const [tenant, subscription] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.tenantSubscription.findUnique({ where: { tenantId } }),
  ]);

  const mode = modeFromRows(tenant, subscription, clock);

  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(tenantId, { mode, expires: Date.now() + CACHE_TTL_MS });
  return mode;
}
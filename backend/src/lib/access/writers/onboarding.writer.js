// backend/src/lib/access/writers/onboarding.writer.js (do not remove this comment)

import { AXIS, ONBOARDING } from "../access.constants.js";
import { assertTransition } from "../transitions.js";
import { assertInTx, lockTenant, notFound, addDays } from "./writer.shared.js";

async function move(tx, tenantId, to, extra = {}) {
  assertInTx(tx);
  await lockTenant(tx, tenantId);
  const t = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { onboardingStatus: true },
  });
  if (!t) throw notFound("Tenant");

  // Idempotent: a double submit or webhook retry is not an error.
  if (t.onboardingStatus === to) return { changed: false, from: t.onboardingStatus, to };

  assertTransition(AXIS.ONBOARDING, t.onboardingStatus, to);
  await tx.tenant.update({
    where: { id: tenantId },
    data: { onboardingStatus: to, ...extra },
  });
  return { changed: true, from: t.onboardingStatus, to };
}

// PENDING -> ONBOARDING (username + password now exist)
export const completeCredentials = (tx, tenantId) =>
  move(tx, tenantId, ONBOARDING.ONBOARDING, { pendingExpiresAt: null });

// ONBOARDING -> COMPLETED on first plan activation. Already COMPLETED is a no-op.
// PENDING -> COMPLETED throws (credentials must exist first).
export const completeOnboarding = (tx, tenantId, now = new Date()) =>
  move(tx, tenantId, ONBOARDING.COMPLETED, { onboardingCompletedAt: now });

// For signup step 1: when a PENDING row should be purged.
export const pendingExpiryFrom = (now, settings) =>
  addDays(now, settings.pendingTimeLimitHours / 24);
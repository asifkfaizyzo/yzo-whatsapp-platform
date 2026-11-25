// backend/src/lib/access/writers/account.writer.js (do not remove this comment)

import { AXIS, ACCOUNT, ACCESS_CODES } from "../access.constants.js";
import { AuthError } from "../access.errors.js";
import { assertTransition } from "../transitions.js";
import { assertInTx, lockTenant, notFound, requireReason } from "./writer.shared.js";

async function loadTenant(tx, tenantId) {
  assertInTx(tx);
  await lockTenant(tx, tenantId);
  const t = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, accountStatus: true, onboardingStatus: true },
  });
  if (!t) throw notFound("Tenant");
  return t;
}

// ACTIVE -> BLOCKED. Reason required. Does NOT touch the subscription.
export async function blockAccount(tx, tenantId, { reason, actorId = null }, now = new Date()) {
  const why = requireReason(reason, "A block reason");
  const t = await loadTenant(tx, tenantId);
  assertTransition(AXIS.ACCOUNT, t.accountStatus, ACCOUNT.BLOCKED);
  await tx.tenant.update({
    where: { id: tenantId },
    data: {
      accountStatus: ACCOUNT.BLOCKED,
      blockedAt: now,
      blockedBy: actorId ? String(actorId) : null,
      blockedReason: why,
    },
  });
  return { before: t.accountStatus, reason: why };
}

// BLOCKED -> ACTIVE. Only the account comes back; cancelled mandates do not.
export async function unblockAccount(tx, tenantId, { actorId = null } = {}, now = new Date()) {
  const t = await loadTenant(tx, tenantId);
  assertTransition(AXIS.ACCOUNT, t.accountStatus, ACCOUNT.ACTIVE);
  await tx.tenant.update({
    where: { id: tenantId },
    data: {
      accountStatus: ACCOUNT.ACTIVE,
      blockedAt: null,
      blockedBy: null,
      blockedReason: null,
      lastUnblockedAt: now,
    },
  });
  return { before: t.accountStatus, unblockedBy: actorId };
}

// ACTIVE | BLOCKED -> DELETED. State fields only; the delete pipeline (B4)
// does tombstoning, data erase and integration cleanup in the same transaction.
// Returns the previous states so the pipeline knows whether the tenant was COMPLETED.
export async function markAccountDeleted(tx, tenantId, { actorId = null } = {}, now = new Date()) {
  const t = await loadTenant(tx, tenantId);
  assertTransition(AXIS.ACCOUNT, t.accountStatus, ACCOUNT.DELETED);
  await tx.tenant.update({
    where: { id: tenantId },
    data: {
      accountStatus: ACCOUNT.DELETED,
      deletedAt: now,
      deletedBy: actorId ? String(actorId) : null,
    },
  });
  return { beforeAccount: t.accountStatus, beforeOnboarding: t.onboardingStatus };
}

// Guard for services that must refuse BLOCKED / DELETED accounts (assign plan, payments).
export async function assertAccountActive(tx, tenantId) {
  const t = await loadTenant(tx, tenantId);
  if (t.accountStatus === ACCOUNT.ACTIVE) return t;
  throw AuthError.fromCode(
    t.accountStatus === ACCOUNT.BLOCKED
      ? ACCESS_CODES.ACCOUNT_BLOCKED
      : ACCESS_CODES.ACCOUNT_NOT_OPERATIONAL,
    t.accountStatus === ACCOUNT.BLOCKED
      ? "This account is blocked"
      : "This account no longer exists",
  );
}
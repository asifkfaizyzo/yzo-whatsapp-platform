// backend/src/lib/access/writers/addon.writer.js (do not remove this comment)

import { AXIS, ADDON_STATUS } from "../access.constants.js";
import { canTransition, assertTransition } from "../transitions.js";
import { assertInTx, lockAddOn, notFound, invalidArg, toDate } from "./writer.shared.js";

// ACTIVE -> EXPIRED | REVOKED, EXPIRED -> ACTIVE (renewal). REVOKED is terminal.
export async function setAddOnStatus(
  tx, tenantAddOnId, to,
  { actorId = null, expiresAt, strict = true } = {},
  now = new Date(),
) {
  assertInTx(tx);
  if (!Object.values(ADDON_STATUS).includes(to)) throw invalidArg(`Unknown add-on status: ${to}`);

  await lockAddOn(tx, tenantAddOnId);
  const cur = await tx.tenantAddOn.findUnique({
    where: { id: tenantAddOnId },
    select: { id: true, status: true, expiresAt: true },
  });
  if (!cur) throw notFound("Add-on");

  // Renewal while still ACTIVE just moves the end date.
  const isRenewalWhileActive = cur.status === ADDON_STATUS.ACTIVE && to === ADDON_STATUS.ACTIVE && expiresAt;
  if (cur.status === to && !isRenewalWhileActive) {
    return { applied: false, reason: "NO_CHANGE", from: cur.status };
  }
  if (!isRenewalWhileActive && !canTransition(AXIS.ADDON, cur.status, to)) {
    if (strict) assertTransition(AXIS.ADDON, cur.status, to); // throws
    return { applied: false, reason: "ILLEGAL_TRANSITION", from: cur.status };
  }

  const data = { status: to };
  if (to === ADDON_STATUS.REVOKED) {
    data.revokedAt = now;
    data.revokedBy = actorId ? String(actorId) : null;
  }
  if (to === ADDON_STATUS.ACTIVE) {
    if (!expiresAt) throw invalidArg("expiresAt is required when activating an add-on");
    data.expiresAt = toDate(expiresAt, "expiresAt");
    data.revokedAt = null;
    data.revokedBy = null;
  }
  const addOn = await tx.tenantAddOn.update({ where: { id: tenantAddOnId }, data });
  return { applied: true, from: cur.status, to, addOn };
}
// backend/src/lib/access/writers/autopay.writer.js (do not remove this comment)

import { AXIS, AUTOPAY } from "../access.constants.js";
import { canTransition, assertTransition } from "../transitions.js";
import {
  assertInTx, lockSubscription, lockAddOn, notFound, invalidArg,
} from "./writer.shared.js";

// "WEBHOOK": Razorpay event; any legal transition.
// "SYSTEM":  our own code at setup time; may only mark a mandate PENDING or NOT_APPLICABLE.
const SYSTEM_TARGETS = new Set([AUTOPAY.PENDING, AUTOPAY.NOT_APPLICABLE]);
const PLAN_EXTRA = ["razorpaySubscriptionId", "razorpayCustomerId", "autopayMethod"];
const ADDON_EXTRA = ["razorpaySubscriptionId"];

function pick(obj = {}, allowed) {
  const out = {};
  for (const k of allowed) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function decide(axisFrom, to, via, strict) {
  if (via !== "WEBHOOK" && via !== "SYSTEM") throw invalidArg(`Unknown autopay writer: ${via}`);
  if (!Object.values(AUTOPAY).includes(to)) throw invalidArg(`Unknown autopay status: ${to}`);
  if (via === "SYSTEM" && !SYSTEM_TARGETS.has(to)) {
    throw invalidArg(`Only a Razorpay webhook can set autopay to ${to}`);
  }
  if (axisFrom === to) return { apply: false, reason: "NO_CHANGE" };
  if (!canTransition(AXIS.AUTOPAY, axisFrom, to)) {
    if (strict) assertTransition(AXIS.AUTOPAY, axisFrom, to); // throws
    return { apply: false, reason: "ILLEGAL_TRANSITION" };
  }
  return { apply: true };
}

export async function setPlanAutopay(tx, tenantId, to, { via = "WEBHOOK", strict = true, extra } = {}) {
  assertInTx(tx);
  await lockSubscription(tx, tenantId);
  const cur = await tx.tenantSubscription.findUnique({
    where: { tenantId },
    select: { autopayStatus: true },
  });
  if (!cur) throw notFound("Subscription");

  const d = decide(cur.autopayStatus, to, via, strict);
  if (!d.apply) return { applied: false, reason: d.reason, from: cur.autopayStatus };

  await tx.tenantSubscription.update({
    where: { tenantId },
    data: { autopayStatus: to, ...pick(extra, PLAN_EXTRA) },
  });
  return { applied: true, from: cur.autopayStatus, to };
}

export async function setAddOnAutopay(tx, tenantAddOnId, to, { via = "WEBHOOK", strict = true, extra } = {}) {
  assertInTx(tx);
  await lockAddOn(tx, tenantAddOnId);
  const cur = await tx.tenantAddOn.findUnique({
    where: { id: tenantAddOnId },
    select: { autopayStatus: true },
  });
  if (!cur) throw notFound("Add-on");

  const d = decide(cur.autopayStatus, to, via, strict);
  if (!d.apply) return { applied: false, reason: d.reason, from: cur.autopayStatus };

  await tx.tenantAddOn.update({
    where: { id: tenantAddOnId },
    data: { autopayStatus: to, ...pick(extra, ADDON_EXTRA) },
  });
  return { applied: true, from: cur.autopayStatus, to };
}
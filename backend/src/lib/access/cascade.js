// backend/src/lib/access/cascade.js (do not remove this comment)

import { assertAccountActive, blockAccount, markAccountDeleted } from "./writers/account.writer.js";
import { completeOnboarding } from "./writers/onboarding.writer.js";
import {
  startTrial, activateSubscription, blockSubscription,
  markExpiredIfDue,
} from "./writers/subscription.writer.js";
import { queueMandateCancels } from "./mandateCancel.queue.js";

// 1 + 2. Plan activated -> subscription ACTIVE + onboarding COMPLETED (first time).
// Used by: verified purchase, autopay charge, trial conversion, admin assign.
export async function activatePlanAccess(tx, tenantId, subscriptionInput, now = new Date()) {
  await assertAccountActive(tx, tenantId); // locks tenants first, then subscription
  const sub = await activateSubscription(tx, tenantId, subscriptionInput, now);
  const onboarding = await completeOnboarding(tx, tenantId, now);
  return { ...sub, onboarding };
}

// 1. Trial started -> subscription TRIALING + onboarding COMPLETED.
export async function startTrialAccess(tx, tenantId, trialInput, now = new Date()) {
  await assertAccountActive(tx, tenantId);
  const sub = await startTrial(tx, tenantId, trialInput, now);
  const onboarding = await completeOnboarding(tx, tenantId, now);
  return { ...sub, onboarding };
}

// 4. Account block -> cancel every plan and add-on mandate immediately.
// The subscription itself is untouched.
export async function cascadeAccountBlock(tx, tenantId, { reason, actorId = null }, now = new Date()) {
  const account = await blockAccount(tx, tenantId, { reason, actorId }, now);
  const cancels = await queueMandateCancels(tx, tenantId, { scope: "ALL", atCycleEnd: false, reason: "ACCOUNT_BLOCKED" });
  return {
    account,
    cancels,
    postCommit: { revokeSessionsForTenant: tenantId, sessionReason: "ACCOUNT_BLOCKED", kickCancelWorker: cancels.length > 0 },
  };
}

// 4 + 7. Account delete -> cancel all mandates immediately.
// The caller (delete pipeline) tombstones, erases data, archives a CUSTOM plan
// and writes the trial registry using the returned previous states.
export async function cascadeAccountDelete(tx, tenantId, { actorId = null }, now = new Date()) {
  const account = await markAccountDeleted(tx, tenantId, { actorId }, now);
  const cancels = await queueMandateCancels(tx, tenantId, { scope: "ALL", atCycleEnd: false, reason: "ACCOUNT_DELETED" });
  return {
    account,
    cancels,
    postCommit: { revokeSessionsForTenant: tenantId, sessionReason: "ACCOUNT_DELETED", kickCancelWorker: cancels.length > 0 },
  };
}

// 4. Subscription block -> cancel the plan mandate (add-ons keep running; the base plan is still operational).
export async function cascadeSubscriptionBlock(tx, tenantId, { reason, actorId = null }, now = new Date()) {
  const subscription = await blockSubscription(tx, tenantId, { reason, actorId }, now);
  const cancels = await queueMandateCancels(tx, tenantId, { scope: "PLAN", atCycleEnd: false, reason: "SUBSCRIPTION_BLOCKED" });
  return { ...subscription, cancels, postCommit: { kickCancelWorker: cancels.length > 0 } };
}

// 5. Admin plan assignment -> cancel a live plan mandate (otherwise it would charge the old plan).
// Call this before activatePlanAccess in the same transaction.
export async function cancelPlanMandateForAssignment(tx, tenantId) {
  const cancels = await queueMandateCancels(tx, tenantId, { scope: "PLAN", atCycleEnd: false, reason: "ADMIN_PLAN_ASSIGNED" });
  return { cancels, postCommit: { kickCancelWorker: cancels.length > 0 } };
}

// 6. Base subscription persisted as EXPIRED -> add-on mandates cancelled at cycle end.
export async function cascadeBaseExpired(tx, tenantId, now = new Date()) {
  const expired = await markExpiredIfDue(tx, tenantId, now);
  if (!expired.changed) return { ...expired, cancels: [], postCommit: { kickCancelWorker: false } };
  const cancels = await queueMandateCancels(tx, tenantId, { scope: "ADDONS", atCycleEnd: true, reason: "BASE_EXPIRED" });
  return { ...expired, cancels, postCommit: { kickCancelWorker: cancels.length > 0 } };
}
// backend/src/modules/superadmin/subscriptions/sradmin.subscriptions.controller.js (do not remove this comment)
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import { extractRequestMeta } from "../../../lib/utils/request.meta.js";
import {
  tenantParamSchema,
  tenantAddOnParamSchema,
  listQuerySchema,
  assignPlanSchema,
  extendSchema,
  graceSchema,
  blockSchema,
  unblockSchema,
  migratePlanSchema,
  updateLimitsSchema,
  grantAddOnSchema,
  revokeAddOnSchema,
} from "./sradmin.subscriptions.schema.js";
import {
  listSubscriptionsService,
  getSubscriptionDetailService,
  assignPlanService,
  extendSubscriptionService,
  setGraceService,
  blockSubscriptionService,
  unblockSubscriptionService,
  migratePlanService,
  updateLimitsService,
  grantAddOnService,
  revokeAddOnService,
  clearPendingPlanService,
} from "./sradmin.subscriptions.service.js";


const actorOf = (req) => ({
  id: req.srAdmin?.id,
  name: req.srAdmin?.name ?? req.srAdmin?.email ?? null,
  email: req.srAdmin?.email ?? null,
});


const ok = (res, message, data) => res.status(200).json({ success: true, message, data });


function parse(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new HttpError(
    400,
    "Validation failed",
    result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
  );
}


// AuthError and HttpError both carry statusCode. Anything else is a bug: log it, hide it.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error("[sradmin.subscriptions] unexpected error", { error: err?.message, stack: err?.stack });
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};


export const listSubscriptions = handle(async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  return ok(res, "Subscriptions fetched", await listSubscriptionsService(q));
});


export const getSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  return ok(res, "Subscription fetched", await getSubscriptionDetailService(tenantId));
});


export const assignPlan = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(assignPlanSchema, req.body);
  const admin = actorOf(req);
  logger.info("[sradmin.subscriptions] assign plan", {
    tenantId,
    adminId: admin.id,
    planId: body.planId,
    assignmentMode: body.assignmentMode,
    billingCycle: body.billingCycle,
  });
  const data = await assignPlanService(tenantId, body, admin, extractRequestMeta(req));
  const message =
    body.assignmentMode === "REQUIRE_ONLINE_PAYMENT"
      ? "Plan staged for online payment"
      : body.assignmentMode === "PAID_OFFLINE"
        ? "Plan assigned with offline payment"
        : "Complimentary plan assigned";
  return ok(res, message, data);
});


export const extendSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(extendSchema, req.body);
  const data = await extendSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Paid period extended", data);
});


export const updateGrace = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(graceSchema, req.body);
  const data = await setGraceService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Grace period updated", data);
});


export const blockSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(blockSchema, req.body);
  const data = await blockSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Subscription blocked", data);
});


export const unblockSubscription = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(unblockSchema, req.body ?? {});
  const data = await unblockSubscriptionService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Subscription unblocked", data);
});


export const updateLimits = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(updateLimitsSchema, req.body);
  const data = await updateLimitsService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, data.changed ? "Limits updated" : "No changes", data);
});


export const grantAddOn = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(grantAddOnSchema, req.body);
  const data = await grantAddOnService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Add-on granted", data);
});


export const revokeAddOn = handle(async (req, res) => {
  const { tenantId, tenantAddOnId } = parse(tenantAddOnParamSchema, req.params);
  const body = parse(revokeAddOnSchema, req.body ?? {});
  const data = await revokeAddOnService(tenantId, tenantAddOnId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Add-on revoked", data);
});

export const migratePlan = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const body = parse(migratePlanSchema, req.body);
  const data = await migratePlanService(tenantId, body, actorOf(req), extractRequestMeta(req));
  return ok(res, body.dryRun ? "Migration preview" : "Plan migrated", data);
});


export const clearPendingPlan = handle(async (req, res) => {
  const { tenantId } = parse(tenantParamSchema, req.params);
  const admin = actorOf(req);
  logger.info("[sradmin.subscriptions] clear pending plan", { tenantId, adminId: admin.id });
  const data = await clearPendingPlanService(tenantId, admin, extractRequestMeta(req));
  return ok(res, "Staged plan cleared", data);
});
// backend/src/modules/superadmin/plans/sradmin.plans.controller.js (do not remove this comment)



import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import { logAdminAction } from "../../../lib/utils/admin.audit.js";
import { extractRequestMeta } from "../../../lib/utils/request.meta.js";
import {
  createPlanSchema,
  updatePlanSchema,
  reorderPlansSchema,
  archivePlanSchema,
  idParamSchema,
  listPlansQuerySchema,
  PLAN_STATUS_LABELS,
} from "./sradmin.plans.schema.js";
import {
  getRegistryMetadataService,
  listPlansService,
  getPlanByIdService,
  createPlanService,
  updatePlanService,
  togglePlanStatusService,
  archivePlanService,
  reorderPlansService,
  deletePlanService,
} from "./sradmin.plans.service.js";



// ─────────────────────────── helpers ───────────────────────────



const actorOf = (req) => ({
  id: req.srAdmin?.id,
  name: req.srAdmin?.name,
  email: req.srAdmin?.email,
});



const label = (status) => PLAN_STATUS_LABELS[status] ?? status;



function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message,
    }));
    throw new HttpError(400, "Validation failed", issues);
  }
  return result.data;
}



const ok = (res, status, message, data, extra = {}) =>
  res.status(status).json({ success: true, message, data, ...extra });



// Errors with a status < 500 are returned as-is ({ success:false, message, code?, errors? }).
// Anything else is logged and hidden behind a generic 500.
const handle = (fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error(`[sradmin.plans] ${req.method} ${req.originalUrl} failed: ${err?.stack || err}`);
      return res.status(500).json({ success: false, message: "Internal server error" });
    }
    const body = { success: false, message: err.message };
    if (err.code) body.code = err.code;
    const details = err.details ?? err.errors;
    if (details) body.errors = details;
    return res.status(status).json(body);
  }
};



// ─────────────────────────── handlers ───────────────────────────



// GET /sradmin/plans
export const listPlans = handle(async (req, res) => {
  const filters = parse(listPlansQuerySchema, req.query);
  const plans = await listPlansService(filters);
  return ok(res, 200, "Plans fetched successfully", plans);
});



// GET /sradmin/plans/registry
export const getRegistry = handle(async (req, res) => {
  const data = getRegistryMetadataService();
  return ok(res, 200, "Entitlement registry fetched successfully", data);
});



// GET /sradmin/plans/:id
export const getPlan = handle(async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const plan = await getPlanByIdService(id);
  return ok(res, 200, "Plan fetched successfully", plan);
});



// POST /sradmin/plans
export const createPlan = handle(async (req, res) => {
  const input = parse(createPlanSchema, req.body);
  const plan = await createPlanService(input);



  await logAdminAction(actorOf(req), extractRequestMeta(req), {
    action: "PLAN_CREATED",
    module: "BILLING",
    description: `Created ${plan.planType} plan '${plan.name}'`,
    targetId: plan.id,
    targetType: "SubscriptionPlan",
    targetName: plan.name,
    metadata: {
      priceUnit: "paise",
      planType: plan.planType,
      isPromo: plan.isPromo,
      visibility: plan.visibility,
      monthlyPrice: plan.monthlyPrice,
      quarterlyPrice: plan.quarterlyPrice,
      annualPrice: plan.annualPrice,
      hasTrial: plan.hasTrial,
      trialDays: plan.trialDays,
      entitlements: plan.entitlements,
      allowedAddOns: plan.allowedAddOns?.map((a) => a.id) ?? [],
    },
  });



  return ok(res, 201, "Plan created successfully", plan);
});



// PUT /sradmin/plans/:id
export const updatePlan = handle(async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const input = parse(updatePlanSchema, req.body);
  const { plan, impact, changes } = await updatePlanService(id, input);



  // Only log real changes (a PUT that changes nothing is not an auditable event)
  if (Object.keys(changes).length > 0) {
    await logAdminAction(actorOf(req), extractRequestMeta(req), {
      action: "PLAN_UPDATED",
      module: "BILLING",
      description: `Updated plan '${plan.name}' (${Object.keys(changes).join(", ")})`,
      targetId: plan.id,
      targetType: "SubscriptionPlan",
      targetName: plan.name,
      metadata: { priceUnit: "paise", changes, impact },
    });
  }



  const notes = ["Plan updated successfully"];
  if (impact.razorpayPlanIdsReset.length) {
    notes.push(
      `price changed; the Razorpay plan will be re-created at the next checkout (${impact.razorpayPlanIdsReset.join(", ")})`
    );
  }



  return ok(res, 200, notes.join(" — "), plan, { impact });
});



// PATCH /sradmin/plans/:id/toggle-status  (deprecate <-> reactivate)
export const togglePlanStatus = handle(async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const { plan, previousStatus } = await togglePlanStatusService(id);



  await logAdminAction(actorOf(req), extractRequestMeta(req), {
    action: "PLAN_STATUS_CHANGED",
    module: "BILLING",
    description: `Plan '${plan.name}' ${label(previousStatus)} → ${label(plan.status)}`,
    targetId: plan.id,
    targetType: "SubscriptionPlan",
    targetName: plan.name,
    metadata: {
      from: previousStatus,
      to: plan.status,
      fromLabel: label(previousStatus),
      toLabel: label(plan.status),
      liveSubscriptions: plan.locks?.liveSubscriptions ?? null,
    },
  });



  const remaining = plan.locks?.liveSubscriptions ?? 0;
  const message =
    plan.status === "INACTIVE"
      ? `Plan deprecated. It is hidden from new subscribers; ${remaining} existing subscriber(s) are unaffected.`
      : "Plan reactivated";



  return ok(res, 200, message, plan);
});



// POST /sradmin/plans/:id/archive
export const archivePlan = handle(async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const { reason } = parse(archivePlanSchema, req.body ?? {});
  const actor = actorOf(req);



  const { plan, previousStatus } = await archivePlanService(id, { actorId: actor.id ?? null });



  await logAdminAction(actor, extractRequestMeta(req), {
    action: "PLAN_ARCHIVED",
    module: "BILLING",
    description: `Archived plan '${plan.name}'`,
    targetId: plan.id,
    targetType: "SubscriptionPlan",
    targetName: plan.name,
    metadata: { from: previousStatus, to: "ARCHIVED", reason: reason ?? null },
  });



  return ok(res, 200, `Plan '${plan.name}' archived`, plan);
});



// PATCH /sradmin/plans/reorder
export const reorderPlans = handle(async (req, res) => {
  const { orderedIds } = parse(reorderPlansSchema, req.body);
  const plans = await reorderPlansService(orderedIds);



  await logAdminAction(actorOf(req), extractRequestMeta(req), {
    action: "PLANS_REORDERED",
    module: "BILLING",
    description: `Reordered ${orderedIds.length} plans`,
    targetType: "SubscriptionPlan",
    metadata: { orderedIds },
  });



  return ok(res, 200, "Plans reordered successfully", plans);
});



// DELETE /sradmin/plans/:id
export const deletePlan = handle(async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const deleted = await deletePlanService(id);



  await logAdminAction(actorOf(req), extractRequestMeta(req), {
    action: "PLAN_DELETED",
    module: "BILLING",
    description: `Deleted plan '${deleted.name}'`,
    targetId: deleted.id,
    targetType: "SubscriptionPlan",
    targetName: deleted.name,
  });



  return ok(res, 200, `Plan '${deleted.name}' deleted successfully`, deleted);
});
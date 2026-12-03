// backend/src/modules/tenant/plans/tenant.plans.controller.js (do not remove this comment)
import {
  listPublicPlansService,
  getPublicPlanByIdService,
  listTenantPlansService,
  startTrialService,
  createPlanOrderService,
  verifyPlanOrderService,
  createPlanSubscriptionService,
  verifyPlanSubscriptionService,
  formatCurrentSubscriptionSummary,
} from "./tenant.plans.service.js";
import { success } from "../../../utils/response.js";
import prisma from "../../../config/prisma.js";

function extractAuditMeta(req) {
  return {
    actorId: req.user?.id || req.tenant?.id || null,
    actorName: req.user?.name || req.tenant?.tenantName || req.tenant?.email || null,
    ipAddress: req.ip || req.headers["x-forwarded-for"] || null,
    userAgent: req.get("user-agent") || null,
  };
}

export async function listPublicPlans(_req, res, next) {
  try {
    const data = await listPublicPlansService();
    return success(res, data, "Public plans fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function getPublicPlanById(req, res, next) {
  try {
    const data = await getPublicPlanByIdService(req.params.id);
    return success(res, data, "Plan fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function listTenantPlans(req, res, next) {
  try {
    const data = await listTenantPlansService(req.tenant.id);
    return success(res, data, "Plans catalog fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function getCurrentSubscriptionSummary(req, res, next) {
  try {
    const sub = await prisma.tenantSubscription.findUnique({
      where: { tenantId: req.tenant.id },
      include: { plan: true, pendingPlan: true },
    });
    const data = formatCurrentSubscriptionSummary(sub);
    return success(res, data, "Subscription summary fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function startTrial(req, res, next) {
  try {
    const data = await startTrialService(
      req.tenant.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, "Free trial started successfully");
  } catch (err) {
    return next(err);
  }
}

export async function createPlanOrder(req, res, next) {
  try {
    const data = await createPlanOrderService(req.tenant.id, req.body);
    return success(res, data, "Plan order created successfully", 201);
  } catch (err) {
    return next(err);
  }
}

export async function verifyPlanOrder(req, res, next) {
  try {
    const data = await verifyPlanOrderService(
      req.tenant.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, "Plan payment verified and subscription activated");
  } catch (err) {
    return next(err);
  }
}

export async function createPlanSubscription(req, res, next) {
  try {
    const data = await createPlanSubscriptionService(req.tenant.id, req.body);
    return success(res, data, "Recurring subscription created successfully", 201);
  } catch (err) {
    return next(err);
  }
}

export async function verifyPlanSubscription(req, res, next) {
  try {
    const data = await verifyPlanSubscriptionService(
      req.tenant.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, "Recurring subscription verified and activated");
  } catch (err) {
    return next(err);
  }
}
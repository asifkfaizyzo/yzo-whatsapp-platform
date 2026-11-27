// backend/src/modules/tenant/addons/tenant.addons.controller.js (do not remove this comment)
import {
  listAvailableAddOnsService,
  listTenantAddOnsService,
  purchaseAddOnService,
  verifyAddOnPaymentService,
  cancelAddOnAutopayService,
  pauseAddOnAutopayService,
  resumeAddOnAutopayService,
} from "./tenant.addons.service.js";
import { success } from "../../../utils/response.js";

function extractAuditMeta(req) {
  return {
    actorId: req.user?.id || req.tenant?.id || null,
    actorName: req.user?.name || req.tenant?.tenantName || req.tenant?.email || null,
    ipAddress: req.ip || req.headers["x-forwarded-for"] || null,
    userAgent: req.get("user-agent") || null,
  };
}

export async function listAvailableAddOns(req, res, next) {
  try {
    const data = await listAvailableAddOnsService(req.tenant.id);
    return success(res, data, "Available add-ons fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function listMyAddOns(req, res, next) {
  try {
    const data = await listTenantAddOnsService(req.tenant.id);
    return success(res, data, "Your add-ons fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function purchaseAddOn(req, res, next) {
  try {
    const data = await purchaseAddOnService(req.tenant.id, req.body);
    return success(res, data, "Add-on checkout created successfully", 201);
  } catch (err) {
    return next(err);
  }
}

export async function verifyAddOnPayment(req, res, next) {
  try {
    const data = await verifyAddOnPaymentService(
      req.tenant.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, "Add-on payment verified");
  } catch (err) {
    return next(err);
  }
}

export async function cancelAddOnAutopay(req, res, next) {
  try {
    const data = await cancelAddOnAutopayService(
      req.tenant.id,
      req.params.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}

export async function pauseAddOnAutopay(req, res, next) {
  try {
    const data = await pauseAddOnAutopayService(
      req.tenant.id,
      req.params.id,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}

export async function resumeAddOnAutopay(req, res, next) {
  try {
    const data = await resumeAddOnAutopayService(
      req.tenant.id,
      req.params.id,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}
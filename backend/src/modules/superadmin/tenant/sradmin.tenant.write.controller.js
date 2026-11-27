// backend/src/modules/superadmin/tenant/sradmin.tenant.write.controller.js (do not remove this comment)
import logger from "../../../config/logger.js";
import { success } from "../../../utils/response.js";
import { parseOrThrow, tenantIdParamSchema } from "./sradmin.tenant.schema.js";
import {
  createTenantBodySchema,
  regenerateTempPasswordBodySchema,
  updateTenantBodySchema,
  deleteTenantBodySchema,
} from "./sradmin.tenant.write.schema.js";
import {
  createTenantService,
  revealTempPasswordService,
  regenerateTempPasswordService,
  updateTenantService,
  deleteTenantService,
} from "./sradmin.tenant.write.service.js";

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error("Tenant write request failed", {
        error: err?.message,
        stack: err?.stack,
      });
      return res.status(500).json({
        success: false,
        message: "Internal server error",
        code: null,
      });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      code: err.code ?? null,
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};

const actorOf = (req) => {
  const a = req.srAdmin || {};
  return {
    id: a.id,
    type: "SUPER_ADMIN",
    name: a.name || a.username || a.email || "Super Admin",
    email: a.email || null,
  };
};

const metaOf = (req) => ({
  ipAddress: req.ip,
  userAgent: req.headers?.["user-agent"] || null,
});

export const createTenant = handle(async (req, res) => {
  const body = parseOrThrow(createTenantBodySchema, req.body ?? {});
  const data = await createTenantService(body, actorOf(req), metaOf(req));
  res.setHeader("Cache-Control", "no-store");
  return success(res, data, "Tenant created successfully", 201);
});

export const revealTempPassword = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const data = await revealTempPasswordService(id, actorOf(req), metaOf(req));
  res.setHeader("Cache-Control", "no-store");
  return success(res, data, "Temporary password revealed", 200);
});

export const regenerateTempPassword = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const body = parseOrThrow(regenerateTempPasswordBodySchema, req.body ?? {});
  const data = await regenerateTempPasswordService(id, body, actorOf(req), metaOf(req));
  res.setHeader("Cache-Control", "no-store");
  return success(res, data, "Temporary password regenerated", 200);
});

export const updateTenant = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const body = parseOrThrow(updateTenantBodySchema, req.body ?? {});
  const data = await updateTenantService(id, body, actorOf(req), metaOf(req));
  return success(res, data, "Tenant updated successfully", 200);
});

export const deleteTenant = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const body = parseOrThrow(deleteTenantBodySchema, req.body ?? {});
  const data = await deleteTenantService(id, body, actorOf(req), metaOf(req));
  return success(res, data, "Tenant deleted successfully", 200);
});
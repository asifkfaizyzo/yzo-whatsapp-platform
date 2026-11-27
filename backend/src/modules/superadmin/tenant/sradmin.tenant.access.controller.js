// backend/src/modules/superadmin/tenant/sradmin.tenant.access.controller.js (do not remove this comment)
import logger from "../../../config/logger.js";
import { success } from "../../../utils/response.js";
import { parseOrThrow, tenantIdParamSchema } from "./sradmin.tenant.schema.js";
import {
  blockTenantBodySchema,
  emptyBodySchema,
  agentIdParamSchema,
  forceLogoutBodySchema,
} from "./sradmin.tenant.access.schema.js";
import {
  blockTenantService,
  unblockTenantService,
  deactivateAgentService,
  reactivateAgentService,
  forceLogoutService,
  listTenantSessionsService,
} from "./sradmin.tenant.access.service.js";


const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error("Tenant access request failed", { error: err?.message, stack: err?.stack });
      return res
        .status(500)
        .json({ success: false, message: "Internal server error", code: null });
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


export const blockTenant = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const body = parseOrThrow(blockTenantBodySchema, req.body ?? {});
  const data = await blockTenantService(id, body, actorOf(req), metaOf(req));
  return success(res, data, "Account blocked", 200);
});


export const unblockTenant = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  parseOrThrow(emptyBodySchema, req.body ?? {});
  const data = await unblockTenantService(id, actorOf(req), metaOf(req));
  return success(res, data, "Account unblocked", 200);
});


export const deactivateAgent = handle(async (req, res) => {
  const { id } = parseOrThrow(agentIdParamSchema, req.params);
  parseOrThrow(emptyBodySchema, req.body ?? {});
  const data = await deactivateAgentService(id, actorOf(req), metaOf(req));
  return success(res, data, "Agent deactivated", 200);
});


export const reactivateAgent = handle(async (req, res) => {
  const { id } = parseOrThrow(agentIdParamSchema, req.params);
  parseOrThrow(emptyBodySchema, req.body ?? {});
  const data = await reactivateAgentService(id, actorOf(req), metaOf(req));
  return success(res, data, "Agent reactivated", 200);
});


export const forceLogout = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const body = parseOrThrow(forceLogoutBodySchema, req.body ?? {});
  const data = await forceLogoutService(id, body, actorOf(req), metaOf(req));
  return success(
    res,
    data,
    data.sessionsEnded > 0 ? "User signed out" : "No active session to end",
    200,
  );
});


export const listSessions = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const data = await listTenantSessionsService(id);
  return success(res, data, "Sessions fetched", 200);
});
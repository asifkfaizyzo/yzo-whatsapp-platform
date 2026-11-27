// backend/src/modules/superadmin/tenant/sradmin.tenant.controller.js (do not remove this comment)

import { success, error } from "../../../utils/response.js";
import {
  parseOrThrow,
  tenantIdParamSchema,
  listTenantsQuerySchema,
} from "./sradmin.tenant.schema.js";
import {
  listTenantsService,
  getTenantStatsService,
  getTenantByIdService,
} from "./sradmin.tenant.service.js";

// Maps AuthError (status + code) to the response; hides unexpected errors.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err.statusCode ?? err.status ?? 500;
    if (status >= 500) {
      console.error("[sradmin.tenant]", err);
      return error(res, "Internal server error", 500);
    }
    return error(res, err.message, status, err.code ?? null);
  }
};

export const listTenants = handle(async (req, res) => {
  const filters = parseOrThrow(listTenantsQuerySchema, req.query);
  const result = await listTenantsService(filters);
  return success(res, result, "Tenants fetched");
});

export const getTenantStats = handle(async (req, res) => {
  const result = await getTenantStatsService();
  return success(res, result, "Tenant stats fetched");
});

export const getTenantById = handle(async (req, res) => {
  const { id } = parseOrThrow(tenantIdParamSchema, req.params);
  const tenant = await getTenantByIdService(id);
  return success(res, tenant, "Tenant fetched");
});
// backend/src/modules/superadmin/addons/sradmin.addons.controller.js (do not remove this comment)
import logger from "../../../config/logger.js";
import { HttpError } from "../../../lib/utils/http.error.js";
import { extractRequestMeta } from "../../../lib/utils/request.meta.js";
import {
  createAddOnSchema,
  updateAddOnSchema,
  reorderAddOnsSchema,
  addOnIdParamSchema,
  listAddOnsQuerySchema,
} from "./sradmin.addons.schema.js";
import {
  listAddOnsService,
  getAddOnByIdService,
  createAddOnService,
  updateAddOnService,
  toggleAddOnStatusService,
  reorderAddOnsService,
  deleteAddOnService,
} from "./sradmin.addons.service.js";

const actorOf = (req) => ({
  id: req.srAdmin.id,
  name: req.srAdmin.name,
  email: req.srAdmin.email,
});

const ok = (res, status, message, data, extra = {}) =>
  res.status(status).json({ success: true, message, data, ...extra });

const parse = (schema, input) => {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new HttpError(
      400,
      "Validation failed",
      result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    );
  }
  return result.data;
};

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err.statusCode ?? err.status ?? 500;
    if (status >= 500) {
      logger.error("[sradmin.addons] unexpected error", {
        error: err.message,
        stack: err.stack,
      });
      return res.status(500).json({ success: false, message: "Something went wrong" });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};

// GET /sradmin/addons
export const listAddOns = handle(async (req, res) => {
  const query = parse(listAddOnsQuerySchema, req.query);
  const data = await listAddOnsService(query);
  return ok(res, 200, "Add-ons fetched", data);
});

// GET /sradmin/addons/:id
export const getAddOn = handle(async (req, res) => {
  const { id } = parse(addOnIdParamSchema, req.params);
  const data = await getAddOnByIdService(id);
  return ok(res, 200, "Add-on fetched", data);
});

// POST /sradmin/addons
export const createAddOn = handle(async (req, res) => {
  const body = parse(createAddOnSchema, req.body);
  const data = await createAddOnService(body, actorOf(req), extractRequestMeta(req));
  return ok(res, 201, "Add-on created", data);
});

// PUT /sradmin/addons/:id
export const updateAddOn = handle(async (req, res) => {
  const { id } = parse(addOnIdParamSchema, req.params);
  const body = parse(updateAddOnSchema, req.body);
  const { addOn, impact } = await updateAddOnService(
    id,
    body,
    actorOf(req),
    extractRequestMeta(req),
  );
  return ok(res, 200, impact.changed ? "Add-on updated" : "No changes detected", addOn, {
    impact,
  });
});

// PATCH /sradmin/addons/:id/toggle-status
export const toggleAddOnStatus = handle(async (req, res) => {
  const { id } = parse(addOnIdParamSchema, req.params);
  const { addOn, impact } = await toggleAddOnStatusService(
    id,
    actorOf(req),
    extractRequestMeta(req),
  );
  const message = addOn.isActive
    ? "Add-on activated. It is available for purchase."
    : `Add-on deactivated. It is hidden from new purchases; ${impact.activeSubscribers} existing holder(s) are unaffected.`;
  return ok(res, 200, message, addOn, { impact });
});

// PATCH /sradmin/addons/reorder
export const reorderAddOns = handle(async (req, res) => {
  const { orderedIds } = parse(reorderAddOnsSchema, req.body);
  const data = await reorderAddOnsService(orderedIds, actorOf(req), extractRequestMeta(req));
  return ok(res, 200, "Add-ons reordered", data);
});

// DELETE /sradmin/addons/:id
export const deleteAddOn = handle(async (req, res) => {
  const { id } = parse(addOnIdParamSchema, req.params);
  const data = await deleteAddOnService(id, actorOf(req), extractRequestMeta(req));
  return ok(res, 200, "Add-on deleted", data);
});
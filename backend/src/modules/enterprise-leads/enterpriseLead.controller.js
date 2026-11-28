// backend/src/modules/enterprise-leads/enterpriseLead.controller.js (do not remove this comment)
import logger from "../../config/logger.js";
import { HttpError } from "../../lib/utils/http.error.js";
import { extractRequestMeta } from "../../lib/utils/request.meta.js";
import { assignPlanSchema } from "../superadmin/subscriptions/sradmin.subscriptions.schema.js";
import {
  submitLeadSchema,
  leadIdParamSchema,
  listLeadsQuerySchema,
  updateStatusSchema,
  updateNotesSchema,
} from "./enterpriseLead.schema.js";
import {
  submitLeadService,
  getMyLeadService,
  withdrawLeadService,
  listLeadsService,
  getLeadService,
  updateLeadStatusService,
  updateLeadNotesService,
  activateLeadService,
} from "./enterpriseLead.service.js";

// Same actor shape as the admin subscriptions controller (assignPlanService
// takes it). Falls back to what authenticate sets.
const actorOf = (req) => ({
  id: req.srAdmin?.id ?? req.actorId ?? null,
  name: req.srAdmin?.name ?? req.srAdmin?.email ?? req.actorEmail ?? null,
  email: req.srAdmin?.email ?? req.actorEmail ?? null,
});

const ok = (res, message, data) =>
  res.status(200).json({ success: true, message, data });

function parse(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  throw new HttpError(
    400,
    "Validation failed",
    result.error.issues.map((i) => ({
      field: i.path.join("."),
      message: i.message,
    })),
  );
}

// AuthError and HttpError both carry statusCode. Anything else is a bug: log it, hide it.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err?.statusCode ?? err?.status ?? 500;
    if (status >= 500) {
      logger.error("[enterprise-leads] unexpected error", {
        error: err?.message,
        stack: err?.stack,
      });
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};

// ── Tenant: submit (req.tenantId is set by requireOnboarding) ──
export const submitEnterpriseLead = handle(async (req, res) => {
  const body = parse(submitLeadSchema, req.body);
  const lead = await submitLeadService(req.tenantId, body);
  return res.status(201).json({
    success: true,
    message: "Enterprise request submitted",
    status: "pending",
    data: lead,
  });
});

// ── Tenant: my latest request (null when none) ──
export const getMyEnterpriseLead = handle(async (req, res) =>
  ok(res, "Enterprise request fetched", await getMyLeadService(req.tenantId)),
);

// ── Tenant: "choose a different plan" withdraws the open request ──
export const resetEnterpriseLead = handle(async (req, res) => {
  const data = await withdrawLeadService(req.tenantId);
  return ok(
    res,
    data.withdrawn ? "Enterprise request withdrawn" : "No open enterprise request",
    data,
  );
});

// ── Admin ──
export const getLeads = handle(async (req, res) => {
  const q = parse(listLeadsQuerySchema, req.query);
  const { items, pagination } = await listLeadsService(q);
  return res.status(200).json({
    success: true,
    message: "Leads fetched",
    data: items,
    pagination,
  });
});

export const getLead = handle(async (req, res) => {
  const { id } = parse(leadIdParamSchema, req.params);
  return ok(res, "Lead fetched", await getLeadService(id));
});

export const updateStatus = handle(async (req, res) => {
  const { id } = parse(leadIdParamSchema, req.params);
  const body = parse(updateStatusSchema, req.body);
  return ok(res, "Status updated", await updateLeadStatusService(id, body, actorOf(req)));
});

export const updateNotes = handle(async (req, res) => {
  const { id } = parse(leadIdParamSchema, req.params);
  const body = parse(updateNotesSchema, req.body);
  return ok(res, "Notes saved", await updateLeadNotesService(id, body.internal_notes));
});

// Body is exactly the admin assign-plan body.
export const activateTenant = handle(async (req, res) => {
  const { id } = parse(leadIdParamSchema, req.params);
  const body = parse(assignPlanSchema, req.body);
  const data = await activateLeadService(id, body, actorOf(req), extractRequestMeta(req));
  return ok(res, "Enterprise account activated successfully", data);
});
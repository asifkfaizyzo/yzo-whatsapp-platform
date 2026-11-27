// backend/src/modules/tenant/users/tenant.users.controller.js (do not remove this comment)
import {
  createUserService,
  getUsersByTenantService,
  getUserByIdService,
  updateUserByIdService,
  deactivateUserByIdService,
  reactivateUserByIdService,
  deleteUserByIdService,
} from "./tenant.users.service.js";


// Same response shapes as before ({ success, data }); failures now carry a real
// status and a `code` (plus `errors` for field problems).
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err.statusCode ?? err.status ?? 500;
    if (status >= 500) {
      console.error("[tenant.users]", err);
      return res
        .status(500)
        .json({ success: false, message: "Internal server error" });
    }
    return res.status(status).json({
      success: false,
      message: err.message,
      code: err.code ?? null,
      ...(err.details ? { errors: err.details } : {}),
    });
  }
};


const tenantIdOf = (req) => req.tenant?.id ?? null;


const actorOf = (req) => ({
  id: req.tenant?.id,
  type: "TENANT",
  name: req.tenant?.tenantName || req.tenant?.email || "Account owner",
  email: req.tenant?.email ?? null,
});


const metaOf = (req) => ({
  ipAddress: req.ip,
  userAgent: req.headers["user-agent"],
});


export const createUser = handle(async (req, res) => {
  const result = await createUserService(
    req.body,
    tenantIdOf(req),
    actorOf(req),
    metaOf(req),
  );
  res.status(201).json({ success: true, message: result.message, data: result });
});


export const getUsersByTenant = handle(async (req, res) => {
  const result = await getUsersByTenantService(tenantIdOf(req));
  res.json({ success: true, data: result });
});


export const getUserById = handle(async (req, res) => {
  const result = await getUserByIdService(req.params.id, tenantIdOf(req));
  res.json({ success: true, data: result });
});


export const updateUserById = handle(async (req, res) => {
  const result = await updateUserByIdService(
    req.params.id,
    tenantIdOf(req),
    req.body,
    actorOf(req),
    metaOf(req),
  );
  res.json({ success: true, data: result });
});


export const deactivateUserById = handle(async (req, res) => {
  const result = await deactivateUserByIdService(
    req.params.id,
    tenantIdOf(req),
    actorOf(req),
    metaOf(req),
  );
  res.json({ success: true, data: result });
});


export const reactivateUserById = handle(async (req, res) => {
  const result = await reactivateUserByIdService(
    req.params.id,
    tenantIdOf(req),
    actorOf(req),
    metaOf(req),
  );
  res.json({ success: true, data: result });
});


export const deleteUserById = handle(async (req, res) => {
  const result = await deleteUserByIdService(
    req.params.id,
    tenantIdOf(req),
    actorOf(req),
    metaOf(req),
  );
  res.json({ success: true, data: result });
});
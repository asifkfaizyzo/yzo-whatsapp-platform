// backend/src/modules/tenant/users/tenant.users.controller.js (do not remove this comment)
import {
  createUserService,
  getUsersByTenantService,
  getUserByIdService,
  updateUserByIdService,
  deactivateUserByIdService,
  reactivateUserByIdService,
  deleteUserByIdService,
  approvePasswordChangeService,
  rejectPasswordChangeService,
  approveForgotPasswordService,
  rejectForgotPasswordService,
  getForgotPasswordLinkService,
} from "./tenant.users.service.js";

export const createUser = async (req, res) => {
  try {
    const tenantId = req.tenant?.id;

    if (!tenantId) {
      return res.status(401).json({
        success: false,
        message: "Tenant not authenticated",
      });
    }

    const result = await createUserService(req.body, tenantId);

    return res.status(201).json({
      success: true,
      message: "User created successfully",
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getUsersByTenant = async (req, res) => {
  try {
    const tenantId = req.tenant.id;
    const result = await getUsersByTenantService(tenantId);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await getUserByIdService(id, tenantId);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const updateUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const data = req.body;
    const result = await updateUserByIdService(id, tenantId, data);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const deactivateUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await deactivateUserByIdService(id, tenantId);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const reactivateUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await reactivateUserByIdService(id, tenantId);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const deleteUserById = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const reassignToUserId =
      req.body?.reassignToUserId || req.query?.reassignToUserId || null;

    const result = await deleteUserByIdService(id, tenantId, reassignToUserId);
    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const approvePasswordChange = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await approvePasswordChangeService(id, tenantId);
    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const rejectPasswordChange = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await rejectPasswordChangeService(id, tenantId);
    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const approveForgotPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await approveForgotPasswordService(id, tenantId);
    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const rejectForgotPassword = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await rejectForgotPasswordService(id, tenantId);
    return res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

export const getForgotPasswordLink = async (req, res) => {
  try {
    const { id } = req.params;
    const tenantId = req.tenant.id;
    const result = await getForgotPasswordLinkService(id, tenantId);
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

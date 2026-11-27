// backend/src/modules/users/user.controller.js (do not remove this comment)
import prisma from "../../config/prisma.js";

import {
  loginUserService,
  logoutUserService,
  refreshUserAccessTokenService,
  getAssignedContacts,
  forgotPasswordUserService,
  resetPasswordUserService,
  getUserProfileService,
  updateUserPasswordService,
  updateAvailabilityService,
  getDashboardStatsService,
  getUnreadBadgeCountService,
} from "./user.service.js";

import { extractRequestMeta } from "../../lib/utils/request.meta.js";

// -- helpers (legacy `-user` URLs keep their status codes; `code` is additive) --
const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: "/",
};

const CLEAR_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  path: "/",
};

const fail = (res, err, status) => {
  if (err?.name === "AuthError") {
    return res.status(status).json({
      success: false,
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
    });
  }
  console.error("[UserAuth:legacy]", err);
  return res
    .status(500)
    .json({ success: false, message: "Internal server error" });
};

// ===============User Login Controller===============
export const loginUser = async (req, res) => {
  try {
    const meta = extractRequestMeta(req);
    const result = await loginUserService(req.body, {
  ...meta,
  platform: req.get("x-client-platform") || null,
});
   const { accessToken, refreshToken, user, passwordChangeRequired } = result;

    res.cookie("user_refreshToken", refreshToken, REFRESH_COOKIE_OPTIONS);

    return res.status(200).json({
      success: true,
      message: "User logged in successfully",
      data: {
        user,
        accessToken,
        refreshToken,
        passwordChangeRequired,
        requiresUsername: false,
      },
    });
  } catch (error) {
    return fail(res, error, 400);
  }
};

// ===============User Logout Controller===============
export const logoutUser = async (req, res) => {
  try {
    const meta = extractRequestMeta(req);
    const refreshToken =
      req.cookies?.user_refreshToken || req.body?.refreshToken;

    if (refreshToken) {
      await logoutUserService(refreshToken, meta);
    }

    res.clearCookie("user_refreshToken", CLEAR_COOKIE_OPTIONS);

    return res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    return fail(res, error, 400);
  }
};

//===========user access token refresh controller===========
export const refreshUserAccessToken = async (req, res) => {
  try {
    const refreshToken =
      req.cookies?.user_refreshToken || req.body?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: "Refresh token not found in cookies or body",
      });
    }

    const result = await refreshUserAccessTokenService(refreshToken);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return fail(res, error, 401);
  }
};

// ===================== FORGOT PASSWORD =====================
export const forgotPasswordUser = async (req, res) => {
  try {
    const { email } = req.body;
    const result = await forgotPasswordUserService(
      email,
      extractRequestMeta(req),
    );
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return fail(res, error, 400);
  }
};

// ===================== RESET PASSWORD =====================
export const resetPasswordUser = async (req, res) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;
    const result = await resetPasswordUserService(
      token,
      newPassword,
      confirmPassword,
      extractRequestMeta(req),
    );
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return fail(res, error, 400);
  }
};

// ===================== ASSIGNED CONTACTS =====================
export const getMyAssignedContacts = async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.user.tenantId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: Missing user information",
      });
    }

    const userId = req.user.id;
    const tenantId = req.user.tenantId;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    const result = await getAssignedContacts(userId, tenantId, {
      page,
      limit,
    });

    return res.status(200).json({
      success: true,
      message: "Assigned contacts fetched successfully",
      ...result,
    });
  } catch (error) {
    console.error("Error in getMyAssignedContacts:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch assigned contacts",
      error: error.message,
    });
  }
};

// ============================================================
// GET LOGGED-IN USER PROFILE
// ============================================================
export const getUserProfile = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const user = await getUserProfileService(req.user.id);

    return res.status(200).json({
      success: true,
      message: "Profile fetched successfully",
      data: user,
    });
  } catch (error) {
    console.error("Error in getUserProfile:", error);
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// ============================================================
// UPDATE USER PASSWORD
// ============================================================
export const updateUserPassword = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const result = await updateUserPasswordService(req.user.id, req.body, {
  sessionId: req.sessionId || null,
});

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Error in updateUserPassword:", error);
    return res.status(400).json({
      success: false,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    });
  }
};

// ============================================================
// UPDATE AGENT AVAILABILITY STATUS
// ============================================================
export const updateAvailability = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const { status } = req.body;
    const validStatuses = ["AVAILABLE", "AWAY", "OFFLINE"];

    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Must be one of: ${validStatuses.join(", ")}`,
      });
    }

    const result = await updateAvailabilityService(req.user.id, status);

    return res.status(200).json({
      success: true,
      message: `Availability updated to ${status}`,
      data: result,
    });
  } catch (error) {
    console.error("Error in updateAvailability:", error);
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// ============================================================
// AGENT DASHBOARD STATS
// ============================================================
export const getDashboardStats = async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.tenantId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const result = await getDashboardStatsService(req.user.id, req.tenantId);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Error in getDashboardStats:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch dashboard stats",
    });
  }
};

// ============================================================
// GLOBAL UNREAD BADGE COUNT
// ============================================================
export const getUnreadBadgeCount = async (req, res) => {
  try {
    if (!req.user || !req.user.id || !req.tenantId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const result = await getUnreadBadgeCountService(req.user.id, req.tenantId);

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error("Error in getUnreadBadgeCount:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch unread count",
    });
  }
};

// -----------------------------------------
// PUSH TOKEN REGISTRATION
// -----------------------------------------
export const registerPushToken = async (req, res) => {
  try {
    const { pushToken } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!pushToken || typeof pushToken !== "string") {
      return res
        .status(400)
        .json({ success: false, message: "pushToken is required" });
    }

    if (!pushToken.startsWith("ExponentPushToken[")) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid push token format" });
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        pushToken,
        pushTokenUpdatedAt: new Date(),
      },
    });

    console.log(
      `Push token saved for agent ${userId}: ${pushToken.substring(0, 30)}...`,
    );

    return res.status(200).json({
      success: true,
      message: "Push token registered",
    });
  } catch (error) {
    console.error("registerPushToken error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to register push token" });
  }
};

export const clearPushToken = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        pushToken: null,
        pushTokenUpdatedAt: new Date(),
      },
    });

    console.log(`Push token cleared for agent ${userId}`);

    return res.status(200).json({
      success: true,
      message: "Push token cleared",
    });
  } catch (error) {
    console.error("clearPushToken error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Failed to clear push token" });
  }
};

// -- Get Notification Preferences --
export const getNotificationPreferences = async (req, res) => {
  try {
    const userId = req.userId || req.user?.id;
    if (!userId)
      return res.status(401).json({ success: false, message: "Unauthorized" });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { notificationPreferences: true },
    });

    const defaults = {
      pushEnabled: true,
      types: {
        new_message: true,
        conversation_reassigned: true,
        broadcast_completed: true,
        template_approved: true,
        template_rejected: true,
      },
    };

    return res.status(200).json({
      success: true,
      data: user?.notificationPreferences || defaults,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// -- Update Notification Preferences --
export const updateNotificationPreferences = async (req, res) => {
  try {
    const userId = req.userId || req.user?.id;
    if (!userId)
      return res.status(401).json({ success: false, message: "Unauthorized" });

    const { pushEnabled, types } = req.body;

    const preferences = {
      pushEnabled: pushEnabled !== undefined ? pushEnabled : true,
      types: {
        new_message: true,
        conversation_reassigned: true,
        broadcast_completed: true,
        template_approved: true,
        template_rejected: true,
        ...(types || {}),
      },
    };

    await prisma.user.update({
      where: { id: userId },
      data: { notificationPreferences: preferences },
    });

    return res.status(200).json({ success: true, data: preferences });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

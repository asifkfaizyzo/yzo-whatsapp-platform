// tenant-web/src/api/user.js (do not remove this comment)
import api from "./axios";

const USER_BASE_URL = `${import.meta.env.VITE_BACKEND_URL}/tenant/user`;

/**
 * Fetch the logged-in user profile (with tenant info)
 */
export const getUserProfile = async () => {
  try {
    const response = await api.get(`${USER_BASE_URL}/me`);
    return {
      success: true,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to fetch user profile",
    };
  }
};

/**
 * Request tenant approval to change user's own password
 */
export const requestUserPasswordChange = async () => {
  try {
    const response = await api.post(`${USER_BASE_URL}/request-password-change`);
    return {
      success: true,
      message: response.data.message,
      data: response.data.data,
    };
  } catch (error) {
    return {
      success: false,
      message:
        error.response?.data?.message || "Failed to request password change",
    };
  }
};

/**
 * Update user's own password
 */
export const updateUserPassword = async ({
  currentPassword,
  newPassword,
  confirmPassword,
}) => {
  try {
    const response = await api.put(`${USER_BASE_URL}/change-password`, {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    return {
      success: true,
      message: response.data.message,
    };
  } catch (error) {
    return {
      success: false,
      message: error.response?.data?.message || "Failed to update password",
    };
  }
};

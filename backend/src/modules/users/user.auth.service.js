// backend/src/modules/users/user.auth.service.js (do not remove this comment)

import { verifyRecaptcha } from "../../utils/recaptcha.js";
import { AuthError } from "../../lib/access/access.errors.js";
import {
  loginAgent,
  loginAgentWithGoogle,
  refreshAgentSession,
  logoutAgentSession,
  requestAgentPasswordReset,
  resetAgentPassword,
} from "./user.auth.core.js";

// -----------------------------------------------------------
// 1. LOGIN (Email or Username + Password)
// -----------------------------------------------------------
export const loginService = async ({
  identifier,
  email,
  password,
  recaptchaToken,
  ip,
  userAgent,
}) => {
  const captchaOk = await verifyRecaptcha(recaptchaToken, "login");
  if (!captchaOk) throw new AuthError("reCAPTCHA verification failed", 403);

  const loginId = identifier || email;
  if (!loginId) throw new AuthError("Email or username is required", 400);

  const result = await loginAgent({
    identifier: loginId,
    password,
    ip,
    userAgent,
  });

  return {
    user: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    requiresUsername: false, // username is mandatory now, legacy guard removed
    passwordChangeRequired: result.passwordChangeRequired,
    access: result.access,
  };
};

// -----------------------------------------------------------
// 2. LOGOUT
// -----------------------------------------------------------
export const logoutService = async ({ refreshToken, ip, userAgent }) =>
  logoutAgentSession({ refreshToken, ip, userAgent });

// -----------------------------------------------------------
// 3. REFRESH TOKEN (rotates)
// -----------------------------------------------------------
export const refreshTokenService = async ({ refreshToken }) => {
  const result = await refreshAgentSession({ refreshToken, rotate: true });
  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    access: result.access,
  };
};

// -----------------------------------------------------------
// 4. FORGOT PASSWORD
// -----------------------------------------------------------
export const forgotPasswordService = async ({ email, ip, userAgent }) =>
  requestAgentPasswordReset({ email, ip, userAgent });

// -----------------------------------------------------------
// 5. RESET PASSWORD
// -----------------------------------------------------------
export const resetPasswordService = async ({
  token,
  newPassword,
  ip,
  userAgent,
}) => resetAgentPassword({ token, newPassword, ip, userAgent });

// -----------------------------------------------------------
// 6. GOOGLE LOGIN (existing agents only)
// -----------------------------------------------------------
export const googleLoginService = async ({ email, ip, userAgent }) => {
  const result = await loginAgentWithGoogle({ email, ip, userAgent });
  return {
    user: result.user,
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    passwordChangeRequired: result.passwordChangeRequired,
    access: result.access,
  };
};

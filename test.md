The grep is clean, so B3a-1 is closed.

- **Wizard steps:** `CompanyDetails.jsx` sends step 4 and `BusinessDetails.jsx` sends step 5, which matches the 4-5 range. No change is needed.
- **`/set-username`:** nothing in tenant-web calls it. The comment at `auth.js:397` says "steps 4, 5, 6, 7", which is stale. It's cosmetic, and I'll put it in F8.

Below is B3a-2. Both agent stacks now go through one core file, `user.auth.core.js`. The two stacks keep their own response shapes. I'm giving full files wherever the changes touch most of the file.

## Decisions to know before you paste

- **Tokens:** the core issues tokens with `generateAccessToken` / `generateRefreshToken` and the old stack's payload (`id, email, name, tenantId, type`). The old stack put `name` and `tenantId` in the JWT, and mobile may read them. The new stack gets the same superset. B7 replaces this with `issueSession()`.
- **Refresh:** the old `-user` refresh does not rotate the refresh token. It returns the same one, as before. The new `/refresh` rotates, as before.
- **Status codes:** the old stack keeps its codes (400 on login, forgot and reset; 401 on refresh). Only a `code` field is added.
- **Google login:** the old `/google-login` route in `user.routes.js` was shadowed by the new stack (`app.js:283` mounts first). I removed the route, controller and service function.
- **`/set-username`:** the agent `/set-username` route is removed. The old controller was already broken (it used an undefined `buildUserPayload`). Mobile only called it when `requiresUsername` was true, and that is now never.

## 1. New file: shared agent auth core

```js
// backend/src/modules/users/user.auth.core.js (do not remove this comment)

import prisma from "../../config/prisma.js";
import { hashPassword, comparePassword } from "../../utils/hash.js";
import { generateResetToken, hashResetToken } from "../../utils/resetToken.js";
import {
  saveRefreshToken,
  deleteRefreshToken,
  findRefreshToken,
} from "../auth/refreshToken.service.js";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from "../auth/jwt.service.js";
import { sendPasswordResetEmail } from "../email/index.js";
import { createAuditLog } from "../audit/audit.service.js";
import { AuthError } from "../../lib/access/access.errors.js";
import {
  ACCESS_CODES,
  ACCOUNT,
  SUBSCRIPTION,
  SUBSCRIPTION_GRACE,
  evaluateAccess,
  effectiveSubscription,
} from "../../lib/access/index.js";

// -----------------------------------------------------------
// Shared agent login / refresh / logout / reset core.
// Used by BOTH agent stacks:
//   new stack: user.auth.service.js  (/tenant/user/login, /refresh, ...)
//   old stack: user.service.js       (/tenant/user/login-user, ... -user URLs)
// Rules: password is verified BEFORE any account state is revealed;
// the parent tenant is checked on login AND refresh; lastLoginAt is written.
// B7 replaces issueSession() with the session service.
// -----------------------------------------------------------

const GENERIC_RESET_MESSAGE =
  "If an account with this email exists, a password reset link has been sent.";

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  username: true,
  isActive: true,
  tenantId: true,
  availabilityStatus: true,
  createdAt: true,
};

const USER_SELECT = {
  ...SAFE_USER_SELECT,
  mustChangePassword: true,
  deletedAt: true,
};

const SUBSCRIPTION_SELECT = {
  planId: true,
  currentPlan: true,
  subscriptionStatus: true,
  billingCycle: true,
  planActivatedAt: true,
  planPeriodStart: true,
  planPeriodEnd: true,
  planSource: true,
  moneyReceived: true,
  graceEndsAt: true,
  autopayStatus: true,
  cancelRequestedAt: true,
  dataDeletionDate: true,
};

const TENANT_ACCESS_SELECT = {
  id: true,
  onboardingStatus: true,
  accountStatus: true,
  mustChangePassword: true,
  deletedAt: true,
  subscription: { select: SUBSCRIPTION_SELECT },
};

const NO_SUBSCRIPTION = Object.freeze({
  planId: null,
  billingCycle: null,
  subscriptionStatus: SUBSCRIPTION.NONE,
  planPeriodEnd: null,
  graceEndsAt: null,
});

// Parent tenant missing or deleted: same generic answer as a wrong password.
const DENIED_GENERIC = Object.freeze({
  canLogin: false,
  code: ACCESS_CODES.INVALID_CREDENTIALS,
  message: "Invalid credentials",
});

const logAuth = (fields) =>
  createAuditLog({
    module: "AUTH",
    actorName: fields.actorName || fields.actorEmail || "unknown",
    ...fields,
  }).catch(() => {});

const sanitizeUser = (user) => {
  if (!user) return null;
  const safe = {};
  for (const key of Object.keys(SAFE_USER_SELECT)) {
    if (key in user) safe[key] = user[key];
  }
  safe.mustChangePassword = Boolean(user.mustChangePassword);
  return safe;
};

const summarizeAccess = (access) => ({
  state: access.state ?? null,
  code: access.code ?? null,
  message: access.message ?? null,
  notice: access.notice ?? null,
  canUseApp: Boolean(access.canUseApp),
  passwordChangeOnly: Boolean(access.passwordChangeOnly),
  agentLocked: Boolean(access.agentLocked),
});

const summarizeSubscription = (subscription, now) => {
  const eff = effectiveSubscription(subscription, now);
  return {
    planId: subscription.planId ?? null,
    billingCycle: subscription.billingCycle ?? null,
    subscriptionStatus: eff.inGrace ? SUBSCRIPTION_GRACE : eff.state,
  };
};

const loadAccess = async (user, now) => {
  const tenant = await prisma.tenant.findUnique({
    where: { id: user.tenantId },
    select: TENANT_ACCESS_SELECT,
  });

  if (!tenant || tenant.deletedAt) {
    return { access: DENIED_GENERIC, subscription: NO_SUBSCRIPTION };
  }

  const subscription = tenant.subscription || NO_SUBSCRIPTION;
  const access = evaluateAccess(tenant, subscription, now, {
    kind: "AGENT",
    isActive: Boolean(user.isActive),
    mustChangePassword: Boolean(user.mustChangePassword),
    deletedAt: user.deletedAt ?? null,
  });

  return { access, subscription };
};

const issueSession = async (user) => {
  const accessToken = generateAccessToken({
    id: user.id,
    email: user.email,
    name: user.name,
    tenantId: user.tenantId,
    type: "USER",
  });
  const refreshToken = generateRefreshToken({
    id: user.id,
    tenantId: user.tenantId,
    type: "USER",
  });
  await saveRefreshToken({ token: refreshToken, userId: user.id });
  return { accessToken, refreshToken };
};

const dropToken = (token) => deleteRefreshToken(token).catch(() => {});

const buildSessionResult = (user, access, subscription, now, tokens) => ({
  user: sanitizeUser(user),
  subscription: summarizeSubscription(subscription, now),
  access: summarizeAccess(access),
  passwordChangeRequired: Boolean(access.passwordChangeOnly),
  ...tokens,
});

const failLogin = (user, tenantId, description, ip, userAgent) =>
  logAuth({
    actorId: user?.id || "UNKNOWN",
    actorType: "USER",
    actorName: user?.name || "Unknown",
    actorEmail: user?.email || "N/A",
    action: "LOGIN_FAILED",
    description,
    ipAddress: ip,
    userAgent,
    tenantId: tenantId || undefined,
  });

// -----------------------------------------------------------
// LOGIN (email or username + password)
// -----------------------------------------------------------
export const loginAgent = async ({ identifier, password, ip, userAgent }) => {
  const trimmed = String(identifier || "").trim();
  if (!trimmed || !password) {
    throw new AuthError(
      "Email or username and password are required",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }

  const isEmail = trimmed.includes("@");
  const where = isEmail
    ? { email: trimmed.toLowerCase(), deletedAt: null }
    : { username: { equals: trimmed, mode: "insensitive" }, deletedAt: null };

  const user = await prisma.user.findFirst({
    where,
    select: { ...USER_SELECT, password: true },
  });

  // 1. Password first: nothing about the account is revealed before this.
  const passwordMatch = user?.password
    ? await comparePassword(password, user.password)
    : false;

  if (!user || !passwordMatch) {
    failLogin(
      user,
      user?.tenantId,
      user
        ? "Invalid password attempt"
        : `Failed agent login - ${isEmail ? "email" : "username"} not found`,
      ip,
      userAgent,
    );
    throw AuthError.fromCode(
      ACCESS_CODES.INVALID_CREDENTIALS,
      "Invalid credentials",
    );
  }

  // 2. Account state (agent actor + parent tenant)
  const now = new Date();
  const { access, subscription } = await loadAccess(user, now);

  if (!access.canLogin) {
    failLogin(user, user.tenantId, `Login refused: ${access.code}`, ip, userAgent);
    throw AuthError.fromCode(access.code, access.message);
  }

  // 3. Session
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: now },
  });
  const tokens = await issueSession(user);

  logAuth({
    actorId: user.id,
    actorType: "USER",
    actorName: user.name,
    actorEmail: user.email,
    action: "LOGIN_SUCCESS",
    description: `Agent logged in via ${isEmail ? "email" : "username"}`,
    ipAddress: ip,
    userAgent,
    tenantId: user.tenantId,
  });

  return buildSessionResult(user, access, subscription, now, tokens);
};

// -----------------------------------------------------------
// GOOGLE LOGIN (existing agents only; the caller has already verified
// the Google token and email_verified)
// -----------------------------------------------------------
export const loginAgentWithGoogle = async ({ email, ip, userAgent }) => {
  const normalizedEmail = String(email || "").toLowerCase().trim();

  const user = await prisma.user.findFirst({
    where: { email: normalizedEmail, deletedAt: null },
    select: USER_SELECT,
  });

  if (!user) {
    throw new AuthError(
      "No agent account found with this email. Please contact your admin to create an account first.",
      404,
      ACCESS_CODES.NOT_FOUND,
    );
  }

  const now = new Date();
  const { access, subscription } = await loadAccess(user, now);

  if (!access.canLogin) {
    failLogin(user, user.tenantId, `Google login refused: ${access.code}`, ip, userAgent);
    throw AuthError.fromCode(access.code, access.message);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: now },
  });
  const tokens = await issueSession(user);

  logAuth({
    actorId: user.id,
    actorType: "USER",
    actorName: user.name,
    actorEmail: user.email,
    action: "LOGIN_SUCCESS",
    description: "Agent logged in via Google OAuth",
    ipAddress: ip,
    userAgent,
    tenantId: user.tenantId,
  });

  return buildSessionResult(user, access, subscription, now, tokens);
};

// -----------------------------------------------------------
// REFRESH. rotate=true  -> new refresh token (new stack)
//          rotate=false -> same refresh token kept (old -user stack)
// The parent tenant is checked on EVERY refresh.
// -----------------------------------------------------------
export const refreshAgentSession = async ({ refreshToken, rotate = true }) => {
  const invalid = () =>
    AuthError.fromCode(
      ACCESS_CODES.INVALID_CREDENTIALS,
      "Invalid or expired refresh token",
    );

  const record = await findRefreshToken(refreshToken, "USER");
  if (
    !record ||
    record.isRevoked ||
    record.revokedAt ||
    (record.expiresAt && record.expiresAt < new Date())
  ) {
    throw invalid();
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    await dropToken(refreshToken);
    throw invalid();
  }

  const user = await prisma.user.findFirst({
    where: { id: record.userId || decoded.id, deletedAt: null },
    select: USER_SELECT,
  });
  if (!user) {
    await dropToken(refreshToken);
    throw invalid();
  }

  const now = new Date();
  const { access, subscription } = await loadAccess(user, now);
  if (!access.canLogin) {
    await dropToken(refreshToken);
    throw AuthError.fromCode(access.code, access.message);
  }

  let tokens;
  if (rotate) {
    await dropToken(refreshToken);
    tokens = await issueSession(user);
  } else {
    tokens = {
      accessToken: generateAccessToken({
        id: user.id,
        email: user.email,
        name: user.name,
        tenantId: user.tenantId,
        type: "USER",
      }),
      refreshToken: record.token || refreshToken,
    };
  }

  return buildSessionResult(user, access, subscription, now, tokens);
};

// -----------------------------------------------------------
// LOGOUT (idempotent: an unknown or already-deleted token is fine)
// -----------------------------------------------------------
export const logoutAgentSession = async ({ refreshToken, ip, userAgent }) => {
  let owner = null;
  try {
    const record = await prisma.refreshToken.findFirst({
      where: { token: refreshToken },
      select: {
        user: { select: { id: true, name: true, email: true, tenantId: true } },
      },
    });
    owner = record?.user ?? null;
  } catch {
    // ignore, logout must not fail
  }

  await dropToken(refreshToken);

  if (owner) {
    logAuth({
      actorId: owner.id,
      actorType: "USER",
      actorName: owner.name,
      actorEmail: owner.email,
      action: "LOGOUT",
      description: "Agent logged out",
      ipAddress: ip,
      userAgent,
      tenantId: owner.tenantId,
    });
  }

  return { message: "Logged out successfully" };
};

// -----------------------------------------------------------
// FORGOT PASSWORD (always the same answer)
// -----------------------------------------------------------
export const requestAgentPasswordReset = async ({ email, ip, userAgent }) => {
  const normalizedEmail = String(email || "").toLowerCase().trim();

  const user = await prisma.user.findFirst({
    where: { email: normalizedEmail, deletedAt: null },
    select: {
      id: true,
      email: true,
      isActive: true,
      tenantId: true,
      tenant: { select: { accountStatus: true, deletedAt: true } },
    },
  });

  if (
    !user ||
    !user.isActive ||
    !user.tenant ||
    user.tenant.deletedAt ||
    user.tenant.accountStatus !== ACCOUNT.ACTIVE
  ) {
    return { message: GENERIC_RESET_MESSAGE };
  }

  const { token: plainToken, hash, expiresAt } = generateResetToken();

  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: hash, resetTokenExpiry: expiresAt },
  });

  try {
    await sendPasswordResetEmail(normalizedEmail, plainToken, "USER");
  } catch (err) {
    console.error("[forgotPassword:User] Email send failed:", err.message);
  }

  logAuth({
    actorId: user.id,
    actorType: "USER",
    actorEmail: normalizedEmail,
    action: "PASSWORD_RESET_REQUESTED",
    description: "Password reset link requested",
    ipAddress: ip,
    userAgent,
    tenantId: user.tenantId,
  });

  return { message: GENERIC_RESET_MESSAGE };
};

// -----------------------------------------------------------
// RESET PASSWORD. Clears the temp-password flag and ends all sessions.
// (B7 moves the session revocation onto the session service.)
// -----------------------------------------------------------
export const resetAgentPassword = async ({
  token,
  newPassword,
  ip,
  userAgent,
}) => {
  const user = await prisma.user.findFirst({
    where: {
      resetToken: hashResetToken(token),
      resetTokenExpiry: { gt: new Date() },
      deletedAt: null,
    },
    select: { id: true, email: true, tenantId: true },
  });

  if (!user) {
    throw new AuthError("Invalid or expired reset token", 400);
  }

  const hashedPassword = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        resetToken: null,
        resetTokenExpiry: null,
      },
    }),
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
  ]);

  logAuth({
    actorId: user.id,
    actorType: "USER",
    actorEmail: user.email,
    action: "PASSWORD_RESET_COMPLETED",
    description: "Password successfully reset",
    ipAddress: ip,
    userAgent,
    tenantId: user.tenantId,
  });

  return { message: "Password has been reset successfully. Please log in." };
};
```

## 2. New stack: `user.auth.service.js` (full replacement)

```js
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
```

## 3. New stack: `user.auth.controller.js` (full replacement)

`handle` now passes `err.code`. Google tokens need `email_verified`. The set-username handler is gone.

```js
// backend/src/modules/users/user.auth.controller.js (do not remove this comment)

import { OAuth2Client } from "google-auth-library";
import { success, error } from "../../utils/response.js";
import { AuthError } from "../../lib/access/access.errors.js";
import {
  loginService,
  logoutService,
  refreshTokenService,
  forgotPasswordService,
  resetPasswordService,
  googleLoginService,
} from "./user.auth.service.js";

// -----------------------------------------------------------
// HELPERS
// -----------------------------------------------------------
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/",
};

const setRefreshCookie = (res, token) => {
  res.cookie("user_refreshToken", token, COOKIE_OPTIONS);
};

const clearAuthCookies = (res) => {
  const clearOpts = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    path: "/",
  };
  res.clearCookie("user_refreshToken", clearOpts);
};

const getIp = (req) =>
  req.ip ||
  req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
  req.connection?.remoteAddress ||
  null;

const getUserAgent = (req) => req.get("user-agent") || null;

// -- Google Verification --
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const verifyGoogleCredential = async (credential) => {
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: [
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_ID_MOBILE,
    ].filter(Boolean),
  });
  const payload = ticket.getPayload();
  if (!payload?.email) {
    throw new Error("Google account does not have an email address");
  }
  if (payload.email_verified !== true && payload.email_verified !== "true") {
    throw new AuthError(
      "Your Google email address is not verified. Verify it with Google and try again.",
      403,
      "EMAIL_NOT_VERIFIED",
    );
  }
  return { email: payload.email };
};

// -----------------------------------------------------------
// ERROR HANDLER WRAPPER (passes err.code through)
// -----------------------------------------------------------
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.name === "AuthError") {
      return error(res, err.message, err.statusCode, err.code);
    }
    console.error(`[UserAuth] ${err.message}`, err.stack);
    return error(res, "Internal server error", 500);
  }
};

// -----------------------------------------------------------
// 1. LOGIN
// -----------------------------------------------------------
export const login = handle(async (req, res) => {
  const { identifier, email, password, recaptchaToken } = req.body;

  const result = await loginService({
    identifier,
    email,
    password,
    recaptchaToken,
    ip: getIp(req),
    userAgent: getUserAgent(req),
  });

  setRefreshCookie(res, result.refreshToken);

  return success(res, {
    user: result.user,
    accessToken: result.accessToken,
    requiresUsername: false,
    passwordChangeRequired: result.passwordChangeRequired,
    access: result.access,
  });
});

// -----------------------------------------------------------
// 2. LOGOUT
// -----------------------------------------------------------
export const logout = handle(async (req, res) => {
  const refreshToken =
    req.cookies?.user_refreshToken || req.body?.refreshToken;

  if (refreshToken) {
    await logoutService({
      refreshToken,
      ip: getIp(req),
      userAgent: getUserAgent(req),
    });
  }

  clearAuthCookies(res);

  return success(res, null, "Logged out successfully");
});

// -----------------------------------------------------------
// 3. REFRESH TOKEN
// -----------------------------------------------------------
export const refresh = handle(async (req, res) => {
  const refreshToken =
    req.cookies?.user_refreshToken || req.body?.refreshToken;

  if (!refreshToken) {
    return error(res, "Refresh token not found", 401);
  }

  const result = await refreshTokenService({ refreshToken });

  setRefreshCookie(res, result.refreshToken);

  return success(res, {
    accessToken: result.accessToken,
    access: result.access,
  });
});

// -----------------------------------------------------------
// 4. FORGOT PASSWORD
// -----------------------------------------------------------
export const forgotPassword = handle(async (req, res) => {
  const { email } = req.body;

  const result = await forgotPasswordService({
    email,
    ip: getIp(req),
    userAgent: getUserAgent(req),
  });

  return success(res, null, result.message);
});

// -----------------------------------------------------------
// 5. RESET PASSWORD
// -----------------------------------------------------------
export const resetPassword = handle(async (req, res) => {
  const { token, newPassword } = req.body;

  const result = await resetPasswordService({
    token,
    newPassword,
    ip: getIp(req),
    userAgent: getUserAgent(req),
  });

  return success(res, null, result.message);
});

// -----------------------------------------------------------
// 6. GOOGLE LOGIN
// -----------------------------------------------------------
export const googleLogin = handle(async (req, res) => {
  const { credential } = req.body;

  const oauthData = await verifyGoogleCredential(credential);

  const result = await googleLoginService({
    email: oauthData.email,
    ip: getIp(req),
    userAgent: getUserAgent(req),
  });

  setRefreshCookie(res, result.refreshToken);

  return success(res, {
    user: result.user,
    accessToken: result.accessToken,
    passwordChangeRequired: result.passwordChangeRequired,
    access: result.access,
  });
});
```

## 4. New stack: routes (full replacement) and schema edit

```js
// backend/src/modules/users/user.auth.routes.js (do not remove this comment)

import { Router } from "express";
import * as ctrl from "./user.auth.controller.js";
import {
  authLimiter,
  resetLimiter,
} from "../../middleware/rateLimiter.js";
import validate from "../../middleware/validate.js";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  googleLoginSchema,
} from "./user.auth.schema.js";

const router = Router();

// All public. The legacy PUT /set-username guard is removed:
// username is mandatory for agents from creation.
router.post("/login", authLimiter, validate(loginSchema), ctrl.login);
router.post("/logout", validate(logoutSchema), ctrl.logout);
router.post("/refresh", validate(refreshSchema), ctrl.refresh);

router.post(
  "/forgot-password",
  resetLimiter,
  validate(forgotPasswordSchema),
  ctrl.forgotPassword,
);
router.post(
  "/reset-password",
  resetLimiter,
  validate(resetPasswordSchema),
  ctrl.resetPassword,
);

router.post(
  "/google-login",
  authLimiter,
  validate(googleLoginSchema),
  ctrl.googleLogin,
);

export default router;
```

`user.auth.schema.js`: delete this block (find only, replace with nothing):

```js
// -----------------------------------------------------------
// SET USERNAME (Legacy guard)
// -----------------------------------------------------------
export const setUsernameSchema = z.object({
  body: z.object({
    username: z
      .string({ required_error: "Username is required" })
      .min(4, "Username must be at least 4 characters")
      .regex(
        /^[a-z0-9_]+$/,
        "Username can only contain lowercase letters, numbers, and underscores",
      ),
  }),
});
```

## 5. Old `-user` stack: `user.service.js` (full replacement)

The auth functions now delegate to the core and keep their old response shapes.

```js
// backend/src/modules/users/user.service.js (do not remove this comment)
import bcrypt from "bcrypt";
import prisma from "../../config/prisma.js";
import { createAuditLog } from "../audit/audit.service.js";
import { AuthError } from "../../lib/access/access.errors.js";
import { ACCESS_CODES } from "../../lib/access/index.js";
import {
  loginAgent,
  logoutAgentSession,
  refreshAgentSession,
  requestAgentPasswordReset,
  resetAgentPassword,
} from "./user.auth.core.js";

// Compat shim for the frozen mobile app: it used to receive the tenant's old
// status string here. A login that reaches this point is always an operational
// tenant, so keep the same literal. Remove when the mobile dev updates.
const LEGACY_TENANT_STATUS = "APPROVED";

// =========user Login Service =========
export const loginUserService = async (data, meta = {}) => {
  const { email, password } = data;

  if (!email || !password) {
    throw new AuthError(
      "Email and password are required",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }

  const r = await loginAgent({
    identifier: email,
    password,
    ip: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    message: "Login successful",
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    passwordChangeRequired: r.passwordChangeRequired,
    user: {
      id: r.user.id,
      name: r.user.name,
      email: r.user.email,
      tenantId: r.user.tenantId,
      type: "USER",
      status: LEGACY_TENANT_STATUS,
      isActive: r.user.isActive,
      planId: r.subscription.planId,
      subscriptionStatus: r.subscription.subscriptionStatus,
      billingCycle: r.subscription.billingCycle,
      // additive
      username: r.user.username,
      mustChangePassword: r.user.mustChangePassword,
      access: r.access,
    },
  };
};

// =========user logout service =========
export const logoutUserService = async (refreshToken, meta = {}) => {
  if (!refreshToken) {
    throw new AuthError(
      "Refresh token required",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }

  return logoutAgentSession({
    refreshToken,
    ip: meta.ipAddress,
    userAgent: meta.userAgent,
  });
};

// =========user access token refresh service =========
// Same refresh token keeps working (no rotation) - mobile depends on this.
export const refreshUserAccessTokenService = async (refreshToken) => {
  if (!refreshToken) {
    throw new AuthError(
      "Refresh token required",
      401,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }

  const r = await refreshAgentSession({ refreshToken, rotate: false });

  return {
    message: "Token refreshed successfully",
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    access: r.access,
  };
};

// ===================== FORGOT PASSWORD =====================
export const forgotPasswordUserService = async (email, meta = {}) => {
  if (!email) {
    throw new AuthError("Email is required", 400, ACCESS_CODES.INVALID_ARGUMENT);
  }
  return requestAgentPasswordReset({
    email,
    ip: meta.ipAddress,
    userAgent: meta.userAgent,
  });
};

// ===================== RESET PASSWORD =====================
export const resetPasswordUserService = async (
  token,
  newPassword,
  confirmPassword,
  meta = {},
) => {
  if (!token || !newPassword) {
    throw new AuthError(
      "Token and new password are required",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    throw new AuthError(
      "Passwords do not match",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }
  if (newPassword.length < 8) {
    throw new AuthError(
      "Password must be at least 8 characters long",
      400,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }
  return resetAgentPassword({
    token,
    newPassword,
    ip: meta.ipAddress,
    userAgent: meta.userAgent,
  });
};

// ===================== ASSIGNED CONTACTS =====================
export const getAssignedContacts = async (userId, tenantId, options = {}) => {
  const page = options.page || 1;
  const limit = options.limit || 20;
  const skip = (page - 1) * limit;

  const where = {
    assignedTo: userId,
    tenantId: tenantId, // tenant isolation
    isActive: true,
    isBlocked: false,
  };

  const [contacts, total] = await Promise.all([
    prisma.contact.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ assignedAt: "desc" }, { updatedAt: "desc" }],
      select: {
        id: true,
        phone: true,
        email: true,
        company: true,
        contactTags: {
          include: {
            tag: true,
          },
        },
        countryCode: true,
        whatsappId: true,
        assignedAt: true,
        createdAt: true,
        updatedAt: true,
        tenant: {
          select: { id: true },
        },
      },
    }),

    prisma.contact.count({ where }),
  ]);

  return {
    contacts,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
};

// ============================================================
// GET LOGGED-IN USER PROFILE (with tenant info)
// ============================================================
export const getUserProfileService = async (userId) => {
  if (!userId) {
    throw new Error("User ID is required");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      username: true,
      isActive: true,
      mustChangePassword: true,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
      // Tenant info (for showing logo and company name)
      tenant: {
        select: {
          id: true,
          tenantName: true,
          logo: true,
        },
      },
    },
  });

  if (!user) {
    throw new Error("User not found");
  }

  return user;
};

// ============================================================
// UPDATE USER PASSWORD (User changes their own password)
// Clears the temp-password flag. Still ends ALL sessions, including the
// caller's, until B7 adds the session id (then: other sessions only).
// ============================================================
export const updateUserPasswordService = async (
  userId,
  { currentPassword, newPassword, confirmPassword },
) => {
  if (!currentPassword) {
    throw new Error("Current password is required");
  }
  if (!newPassword || !confirmPassword) {
    throw new Error("New password and confirm password are required");
  }
  if (newPassword !== confirmPassword) {
    throw new Error("New passwords do not match");
  }
  if (newPassword.length < 8) {
    throw new Error("Password must be at least 8 characters long");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new Error("User not found");
  }

  const isPasswordMatch = await bcrypt.compare(currentPassword, user.password);
  if (!isPasswordMatch) {
    throw new Error("Current password is incorrect");
  }

  if (user.mustChangePassword && newPassword === currentPassword) {
    throw new AuthError(
      "Choose a new password that is different from the temporary one",
      422,
      ACCESS_CODES.INVALID_ARGUMENT,
    );
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        password: hashedPassword,
        passwordChangedAt: new Date(),
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
      },
    }),
    prisma.refreshToken.deleteMany({ where: { userId } }),
  ]);

  await createAuditLog({
    actorId: user.id,
    actorType: "USER",
    actorName: user.name,
    actorEmail: user.email,
    action: "PASSWORD_CHANGED",
    module: "AUTH",
    description: `User "${user.name}" changed their password`,
    tenantId: user.tenantId,
  });

  return {
    message:
      "Password updated successfully. Please log in again on other devices.",
  };
};

// ============================================================
// UPDATE AGENT AVAILABILITY
// ============================================================
export const updateAvailabilityService = async (userId, status) => {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { availabilityStatus: status },
    select: {
      id: true,
      name: true,
      availabilityStatus: true,
    },
  });

  return user;
};

// ============================================================
// DASHBOARD STATS FOR AGENT
// ============================================================
export const getDashboardStatsService = async (userId, tenantId) => {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    assignedContacts,
    openConversations,
    unresolvedTickets,
    messagesToday,
    recentConversations,
  ] = await Promise.all([
    // 1. Total active contacts assigned to this agent
    prisma.contact.count({
      where: {
        assignedTo: userId,
        tenantId,
        isActive: true,
        isBlocked: false,
      },
    }),

    // 2. Open conversations for this agent
    prisma.conversation.count({
      where: {
        tenantId,
        contact: { assignedTo: userId },
        status: "OPEN",
        isArchived: false,
      },
    }),

    // 3. Unresolved tickets for this agent
    prisma.ticket.count({
      where: {
        tenantId,
        userId,
        status: { in: ["OPEN", "IN_PROGRESS"] },
      },
    }),

    // 4. Outbound messages sent today
    prisma.message.count({
      where: {
        senderId: userId,
        senderType: "USER",
        direction: "OUTBOUND",
        createdAt: { gte: todayStart },
      },
    }),

    // 5. Recent conversations for avg response time calculation
    prisma.conversation.findMany({
      where: {
        tenantId,
        contact: { assignedTo: userId },
        firstResponseAt: { not: null },
        incomingAt: { not: null },
        updatedAt: { gte: sevenDaysAgo },
      },
      select: {
        firstResponseAt: true,
        incomingAt: true,
      },
      take: 100,
    }),
  ]);

  // Average first-response time in minutes
  let avgResponseTimeMins = 0;
  if (recentConversations.length > 0) {
    const totalMs = recentConversations.reduce((sum, c) => {
      const diff =
        new Date(c.firstResponseAt).getTime() -
        new Date(c.incomingAt).getTime();
      return sum + (diff > 0 ? diff : 0);
    }, 0);
    avgResponseTimeMins =
      Math.round((totalMs / recentConversations.length / 60000) * 10) / 10;
  }

  return {
    assignedContacts,
    openConversations,
    unresolvedTickets,
    messagesToday,
    avgResponseTimeMins,
  };
};

// ============================================================
// GLOBAL UNREAD BADGE COUNT
// ============================================================
export const getUnreadBadgeCountService = async (userId, tenantId) => {
  const [unreadConversations, unreadNotifications] = await Promise.all([
    // Conversations with unread messages assigned to this agent
    prisma.conversation.count({
      where: {
        tenantId,
        contact: { assignedTo: userId },
        isArchived: false,
        unreadCount: { gt: 0 },
      },
    }),

    // Unread notifications for this user
    prisma.notification.count({
      where: {
        tenantId,
        userId,
        isRead: false,
      },
    }),
  ]);

  return {
    unreadConversations,
    unreadNotifications,
    totalBadge: unreadConversations + unreadNotifications,
  };
};
```

## 6. Old `-user` stack: `user.controller.js` (full replacement)

Existing codes stay (400 on login, forgot and reset; 401 on refresh), with a `code` field added.

```js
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
    const result = await loginUserService(req.body, meta);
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

    const result = await updateUserPasswordService(req.user.id, req.body);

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
```

## 7. Old stack routes: remove the shadowed Google route (`user.routes.js`)

The controller no longer exports `googleLoginUser`, so this edit is required.

Find:
```js
router.post(
  "/google-login",
  validate(googleLoginSchema),
  userController.googleLoginUser,
);
```

Replace with:
```js
// Agent Google login lives in user.auth.routes.js (mounted first on /tenant/user).
```

## 8. SuperAdmin: `AuthError` swap (`sradmin.auth.service.js`)

Edit 1. Find:
```js
import { createAuditLog } from "../../audit/audit.service.js";
```

Replace with:
```js
import { createAuditLog } from "../../audit/audit.service.js";
import { AuthError } from "../../../lib/access/access.errors.js";
```

Edit 2: delete this block (find only, replace with nothing):
```js
// -----------------------------------------------------------
// CUSTOM ERROR
// -----------------------------------------------------------
class AuthError extends Error {
  constructor(message, statusCode = 400, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = "AuthError";
  }
}
```

I left the SuperAdmin controller alone, since it only needed the class swap. Session handling for SuperAdmin waits for B7.

## What changed in behaviour

- **Order of checks:** the password is verified first. A wrong password for a blocked or deactivated agent now returns the generic "Invalid credentials". The correct password returns `ACCOUNT_BLOCKED`, `USER_DEACTIVATED`, `ACCOUNT_NOT_OPERATIONAL` or `PASSWORD_CHANGE_REQUIRED` as applicable.
- **Refresh hole closed:** the old `/refresh-user-access` now checks the parent tenant, so a blocked or deleted tenant can no longer keep refreshing. A refresh that fails the access check deletes the token.
- **EXPIRED tenants:** an agent on an EXPIRED tenant can still log in and refresh. The response carries `access.agentLocked: true` and `access.code` for the locked screen. Route blocking is B3b.
- **Additive fields:** login and refresh responses now carry `access`, `passwordChangeRequired` and `mustChangePassword`.
- **Old-stack payload compat:** the old `user` object keeps `status: "APPROVED"` as a shim for mobile. `subscriptionStatus` is now the new uppercase vocabulary (it was `"inactive"` or a lowercase value). Tell the mobile dev about that one.
- **`lastLoginAt`:** written on every agent login, including Google.
- **Reset:** forgot-password returns the same answer for a blocked or deleted tenant. Reset clears `mustChangePassword`, sets `passwordChangedAt` and revokes sessions in one transaction. The old `-user` forgot/reset now use the same token and email as the new stack, so reset links issued before the deploy stop working.
- **Old-stack bugs fixed along the way:**
  - `logout-user` was always failing. The controller referenced an undefined `meta`, so it returned 400 and never deleted the token.
  - The `notification-preferences` GET and PATCH were throwing because `prisma` was never imported in that controller.
  - `getAssignedContacts` loaded the entire contacts table on every call just to log its count. That is removed.
- **Known gap until B7:** the change-password endpoint still ends all of the user's sessions, including the one that just changed the password. Until then, a forced-change user is logged out when their access token expires. B7 changes this to "other sessions only" once the session ID is in the token.
- **Cleanup list:** `password.service.js` (and `auth.utils.js`, `passwordReset` table) is now unused. I'll list it for deletion at the end of B3.

## Next: B3b (middleware)

I need these in full:

- `backend/src/middleware/authenticate.js`
- `backend/src/middleware/requireTenant.js`
- `backend/src/middleware/requireUser.js`
- `backend/src/middleware/requireTenantOrUser.js`
- `backend/src/middleware/requireSetupAccess.js`
- `backend/src/middleware/subscriptionAccess.js`
- `backend/src/middleware/requireOnboarding.js`
- `backend/src/app.js`, or just the route-mount section (about lines 250-360), so I can see which middleware is applied at mount level and which route files need per-route class declarations.
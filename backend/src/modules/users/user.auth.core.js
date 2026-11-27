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
// A temporary password past its expiry cannot be used to log in or refresh.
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
  tempPasswordExpiresAt: true,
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


const TEMP_PASSWORD_EXPIRED = "TEMP_PASSWORD_EXPIRED";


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


// A temporary password is usable until tempPasswordExpiresAt. After that the agent
// must use "Forgot password", which clears the flag.
const isTempPasswordExpired = (user, now) =>
  Boolean(
    user.mustChangePassword &&
      user.tempPasswordExpiresAt &&
      new Date(user.tempPasswordExpiresAt).getTime() <= now.getTime(),
  );


const tempPasswordExpiredError = () =>
  new AuthError(
    "Your temporary password has expired. Use 'Forgot password' to set a new one.",
    401,
    TEMP_PASSWORD_EXPIRED,
  );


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


  // 2b. Temporary password past its expiry (block/deactivation reasons come first)
  if (isTempPasswordExpired(user, now)) {
    failLogin(user, user.tenantId, `Login refused: ${TEMP_PASSWORD_EXPIRED}`, ip, userAgent);
    throw tempPasswordExpiredError();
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


  // An expired temporary password also ends the session at the next refresh.
  if (isTempPasswordExpired(user, now)) {
    await dropToken(refreshToken);
    throw tempPasswordExpiredError();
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
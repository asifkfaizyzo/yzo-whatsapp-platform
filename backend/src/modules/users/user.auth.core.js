// backend/src/modules/users/user.auth.core.js (do not remove this comment)

import prisma from "../../config/prisma.js";
import { hashPassword, comparePassword } from "../../utils/hash.js";
import { generateResetToken, hashResetToken } from "../../utils/resetToken.js";
import {
  issueSession,
  resolveRefresh,
  rotateRefreshToken,
  mintRefreshToken,
  mintAccessToken,
  logoutSession,
  revokeSessions,
  endSessions,
  SCOPE,
  REVOKE_REASON,
  platformFrom,
} from "../../services/session.service.js";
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
// Sessions: one live session per agent (a new login replaces only that agent's
// older session). The session lives in services/session.service.js.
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

// A refresh on a session that was ended for one of these reasons says why.
const REFRESH_FAILURE = Object.freeze({
  [REVOKE_REASON.REPLACED]: {
    code: ACCESS_CODES.SESSION_REPLACED,
    message:
      "You were signed out because this account was signed in on another device.",
  },
  [REVOKE_REASON.ACCOUNT_BLOCKED]: {
    code: ACCESS_CODES.ACCOUNT_BLOCKED,
    message: "This account has been blocked.",
  },
  [REVOKE_REASON.USER_DEACTIVATED]: {
    code: ACCESS_CODES.USER_DEACTIVATED,
    message: "Your account has been deactivated.",
  },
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

// Claims stay exactly as before: access { id, email, name, tenantId, type },
// refresh { id, tenantId, type }.
const accessClaimsFor = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  tenantId: user.tenantId,
  type: "USER",
});

const refreshClaimsFor = (user) => ({
  id: user.id,
  tenantId: user.tenantId,
  type: "USER",
});

// Creates the agent's one live session (ends their older one) and returns tokens.
const startSession = async (user, { platform, userAgent, ip } = {}) => {
  const session = await issueSession({
    accessClaims: accessClaimsFor(user),
    refreshClaims: refreshClaimsFor(user),
    platform: platformFrom(platform),
    userAgent,
    ipAddress: ip,
  });
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  };
};

// Never throws: a failed cleanup must not hide the real refusal.
const endAgentSessions = (userId, reason) =>
  endSessions(SCOPE.agent(userId), reason).catch(() => {});

// Why a refresh is being refused, as a session revoke reason.
const reasonForDenied = (code) => {
  if (code === ACCESS_CODES.ACCOUNT_BLOCKED)
    return REVOKE_REASON.ACCOUNT_BLOCKED;
  if (code === ACCESS_CODES.USER_DEACTIVATED)
    return REVOKE_REASON.USER_DEACTIVATED;
  if (code === ACCESS_CODES.INVALID_CREDENTIALS)
    return REVOKE_REASON.ACCOUNT_DELETED;
  return REVOKE_REASON.EXPIRED;
};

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
export const loginAgent = async ({
  identifier,
  password,
  ip,
  userAgent,
  platform = null,
}) => {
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
    failLogin(
      user,
      user.tenantId,
      `Login refused: ${access.code}`,
      ip,
      userAgent,
    );
    throw AuthError.fromCode(access.code, access.message);
  }

  // 2b. Temporary password past its expiry (block/deactivation reasons come first)
  if (isTempPasswordExpired(user, now)) {
    failLogin(
      user,
      user.tenantId,
      `Login refused: ${TEMP_PASSWORD_EXPIRED}`,
      ip,
      userAgent,
    );
    throw tempPasswordExpiredError();
  }

  // 3. Session
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: now },
  });
  const tokens = await startSession(user, { platform, userAgent, ip });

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
export const loginAgentWithGoogle = async ({
  email,
  ip,
  userAgent,
  platform = null,
}) => {
  const normalizedEmail = String(email || "")
    .toLowerCase()
    .trim();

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
    failLogin(
      user,
      user.tenantId,
      `Google login refused: ${access.code}`,
      ip,
      userAgent,
    );
    throw AuthError.fromCode(access.code, access.message);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: now },
  });
  const tokens = await startSession(user, { platform, userAgent, ip });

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
// The session id never changes on refresh. The parent tenant is checked on
// EVERY refresh. A replayed or simultaneous refresh with a rotated-out token loses.
// -----------------------------------------------------------
export const refreshAgentSession = async ({ refreshToken, rotate = true }) => {
  const invalid = () =>
    AuthError.fromCode(
      ACCESS_CODES.INVALID_CREDENTIALS,
      "Invalid or expired refresh token",
    );

  const resolved = await resolveRefresh(refreshToken, "USER");
  if (!resolved.ok) {
    const known = REFRESH_FAILURE[resolved.reason];
    if (known) throw new AuthError(known.message, 401, known.code);
    throw invalid();
  }

  const { session, claims } = resolved;
  const sessionId = session?.id || claims?.sid;
  const userId = session?.userId || claims?.id;

  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: USER_SELECT,
  });
  if (!user) {
    await endAgentSessions(userId, REVOKE_REASON.ACCOUNT_DELETED);
    throw invalid();
  }

  const now = new Date();
  const { access, subscription } = await loadAccess(user, now);
  if (!access.canLogin) {
    await endAgentSessions(user.id, reasonForDenied(access.code));
    throw AuthError.fromCode(access.code, access.message);
  }

  // An expired temporary password also ends the session at the next refresh.
  if (isTempPasswordExpired(user, now)) {
    await endAgentSessions(user.id, REVOKE_REASON.EXPIRED);
    throw tempPasswordExpiredError();
  }

  let tokens;
  if (rotate) {
    const newRefreshToken = await mintRefreshToken(
      sessionId,
      refreshClaimsFor(user),
    );
    const swapped = await rotateRefreshToken({
      sessionId,
      oldToken: refreshToken,
      newToken: newRefreshToken,
      now,
    });
    if (!swapped) throw invalid();
    tokens = {
      accessToken: await mintAccessToken(sessionId, accessClaimsFor(user)),
      refreshToken: newRefreshToken,
    };
  } else {
    tokens = {
      accessToken: await mintAccessToken(sessionId, accessClaimsFor(user)),
      refreshToken,
    };
  }

  return buildSessionResult(user, access, subscription, now, tokens);
};

// -----------------------------------------------------------
// LOGOUT (idempotent: an unknown or already-ended session is fine).
// Works from the refresh token, or from the session id when there is no cookie.
// -----------------------------------------------------------
export const logoutAgentSession = async ({
  refreshToken = null,
  sessionId = null,
  ip,
  userAgent,
}) => {
  const { ended, session } = await logoutSession({ refreshToken, sessionId });

  if (ended && session?.userId) {
    let owner = null;
    try {
      owner = await prisma.user.findUnique({
        where: { id: session.userId },
        select: { id: true, name: true, email: true, tenantId: true },
      });
    } catch {
      // ignore, logout must not fail
    }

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
  }

  return { message: "Logged out successfully" };
};

// -----------------------------------------------------------
// FORGOT PASSWORD (always the same answer)
// -----------------------------------------------------------
export const requestAgentPasswordReset = async ({ email, ip, userAgent }) => {
  const normalizedEmail = String(email || "")
    .toLowerCase()
    .trim();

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
// RESET PASSWORD. Clears the temp-password flag and ends all of this agent's
// sessions (password update and session revoke commit together).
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
  const now = new Date();

  const revoked = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        passwordChangedAt: now,
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });
    return revokeSessions(
      tx,
      SCOPE.agent(user.id),
      REVOKE_REASON.PASSWORD_CHANGED,
      { now },
    );
  });
  await revoked.purge();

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

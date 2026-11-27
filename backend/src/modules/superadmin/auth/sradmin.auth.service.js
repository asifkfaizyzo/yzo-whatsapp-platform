// backend/src/modules/superadmin/auth/sradmin.auth.service.js (do not remove this comment)


import prisma from "../../../config/prisma.js";
import { hashPassword, comparePassword } from "../../../utils/hash.js";
import {
  generateResetToken,
  hashResetToken,
} from "../../../utils/resetToken.js";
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
} from "../../../services/session.service.js";
import { sendPasswordResetEmail } from "../../email/index.js";
import { createAuditLog } from "../../audit/audit.service.js";
import { AuthError } from "../../../lib/access/access.errors.js";



// -----------------------------------------------------------
// CONSTANTS & HELPERS
// -----------------------------------------------------------
const SAFE_SRADMIN_SELECT = {
  id: true,
  name: true,
  email: true,
  username: true,
  createdAt: true,
};


const sanitizeSRAdmin = (admin) => {
  if (!admin) return null;
  const safe = {};
  for (const key of Object.keys(SAFE_SRADMIN_SELECT)) {
    if (key in admin) safe[key] = admin[key];
  }
  return safe;
};


// NOTE: JWT type stays "SUPERADMIN" for DB/JWT backward compat.
// Variable names use srAdmin per project convention.
const accessClaimsFor = (admin) => ({
  id: admin.id,
  email: admin.email,
  type: "SUPERADMIN",
});


const refreshClaimsFor = (admin) => ({
  id: admin.id,
  type: "SUPERADMIN",
});


// SuperAdmin keeps MANY live sessions (issueSession never replaces
// older ones for SUPERADMIN). Each login is its own session.
const issueTokens = async (admin, { platform, userAgent, ip } = {}) => {
  const { accessToken, refreshToken } = await issueSession({
    accessClaims: accessClaimsFor(admin),
    refreshClaims: refreshClaimsFor(admin),
    platform: platformFrom(platform),
    userAgent: userAgent || null,
    ipAddress: ip || null,
  });
  return { accessToken, refreshToken };
};


const logAuth = (fields) =>
  createAuditLog({
    module: "AUTH",
    actorName: fields.actorName || fields.actorEmail || "unknown",
    ...fields,
  }).catch(() => {});


// -----------------------------------------------------------
// 1. CREATE SRADMIN (by existing SRAdmin)
// -----------------------------------------------------------
export const createSRAdminService = async ({
  name,
  email,
  password,
  createdBy,
}) => {
  const normalizedEmail = email.toLowerCase().trim();


  // -- Check across all actor tables --
  const [tenant, user, existingAdmin] = await Promise.all([
    prisma.tenant.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: { id: true },
    }),
    prisma.user.findFirst({
      where: { email: normalizedEmail, deletedAt: null },
      select: { id: true },
    }),
    prisma.superAdmin.findFirst({
      where: { email: normalizedEmail },
      select: { id: true },
    }),
  ]);


  if (tenant || user || existingAdmin) {
    throw new AuthError(
      "An account with this email already exists on the platform",
      409,
    );
  }


  const hashedPassword = await hashPassword(password);


  const newAdmin = await prisma.superAdmin.create({
    data: {
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    },
    select: SAFE_SRADMIN_SELECT,
  });


  logAuth({
    actorId: createdBy,
    actorType: "SUPER_ADMIN",
    actorEmail: "system",
    action: "SRADMIN_CREATED",
    description: `New SRAdmin created: ${normalizedEmail}`,
    targetId: newAdmin.id,
    targetType: "SUPER_ADMIN",
    targetName: newAdmin.name,
  });


  return { srAdmin: sanitizeSRAdmin(newAdmin) };
};


// -----------------------------------------------------------
// 2. LOGIN (Email or Username + Password)
// -----------------------------------------------------------
export const loginService = async ({
  identifier,
  password,
  ip,
  userAgent,
  platform,
}) => {
  const trimmed = identifier.trim();
  const isEmail = trimmed.includes("@");


  const where = isEmail
    ? { email: trimmed.toLowerCase() }
    : { username: { equals: trimmed, mode: "insensitive" } };


  const admin = await prisma.superAdmin.findFirst({
    where,
    select: {
      ...SAFE_SRADMIN_SELECT,
      password: true,
    },
  });


  if (!admin) {
    logAuth({
      actorId: "UNKNOWN",
      actorType: "SUPER_ADMIN",
      actorName: "Unknown",
      actorEmail: isEmail ? trimmed : "N/A",
      action: "LOGIN_FAILED",
      description: `Failed SRAdmin login - ${isEmail ? "email" : "username"} not found`,
      ipAddress: ip,
      userAgent,
    });
    throw new AuthError("Invalid credentials", 401);
  }


  const passwordMatch = await comparePassword(password, admin.password);
  if (!passwordMatch) {
    logAuth({
      actorId: admin.id,
      actorType: "SUPER_ADMIN",
      actorName: admin.name,
      actorEmail: admin.email,
      action: "LOGIN_FAILED",
      description: "Invalid password attempt",
      ipAddress: ip,
      userAgent,
    });
    throw new AuthError("Invalid credentials", 401);
  }


  const tokens = await issueTokens(admin, { platform, userAgent, ip });


  logAuth({
    actorId: admin.id,
    actorType: "SUPER_ADMIN",
    actorName: admin.name,
    actorEmail: admin.email,
    action: "LOGIN_SUCCESS",
    description: `SRAdmin logged in via ${isEmail ? "email" : "username"}`,
    ipAddress: ip,
    userAgent,
  });


  return {
    srAdmin: sanitizeSRAdmin(admin),
    ...tokens,
  };
};


// -----------------------------------------------------------
// 3. LOGOUT  (idempotent, never throws; ends only this session)
// -----------------------------------------------------------
export const logoutService = async ({
  refreshToken = null,
  sessionId = null,
  adminId = null,
} = {}) => {
  const { ended, session } = await logoutSession({ refreshToken, sessionId });


  if (ended && session?.superAdminId) {
    logAuth({
      actorId: session.superAdminId || adminId || "UNKNOWN",
      actorType: "SUPER_ADMIN",
      actorEmail: "unknown",
      action: "LOGOUT",
      description: "SRAdmin logged out",
    });
  }


  return { message: "Logged out successfully" };
};


// -----------------------------------------------------------
// 4. REFRESH TOKEN
//    Same session id through every refresh; the refresh token
//    rotates with a compare-and-swap so a replay or a double
//    refresh cannot both win.
// -----------------------------------------------------------
export const refreshTokenService = async ({ refreshToken }) => {
  const resolved = await resolveRefresh(refreshToken, "SUPERADMIN");
  if (!resolved.ok) {
    throw new AuthError("Invalid or expired refresh token", 401);
  }


  const { session, claims } = resolved;
  const adminId = session?.superAdminId || claims?.id;


  const admin = await prisma.superAdmin.findFirst({
    where: { id: adminId },
    select: SAFE_SRADMIN_SELECT,
  });


  if (!admin) {
    await endSessions(SCOPE.admin(adminId), REVOKE_REASON.ACCOUNT_DELETED);
    throw new AuthError("SRAdmin account not found", 401);
  }


  const newRefreshToken = await mintRefreshToken(
    session.id,
    refreshClaimsFor(admin),
  );


  const swapped = await rotateRefreshToken({
    sessionId: session.id,
    oldToken: refreshToken,
    newToken: newRefreshToken,
  });
  if (!swapped) {
    throw new AuthError("Invalid or expired refresh token", 401);
  }


  const accessToken = await mintAccessToken(
    session.id,
    accessClaimsFor(admin),
  );


  return { accessToken, refreshToken: newRefreshToken };
};


// -----------------------------------------------------------
// 5. FORGOT PASSWORD
// -----------------------------------------------------------
export const forgotPasswordService = async ({ email, ip, userAgent }) => {
  const normalizedEmail = email.toLowerCase().trim();


  const admin = await prisma.superAdmin.findFirst({
    where: { email: normalizedEmail },
    select: { id: true, email: true },
  });


  const genericMessage =
    "If an account with this email exists, a password reset link has been sent.";


  if (!admin) return { message: genericMessage };


  const { token: plainToken, hash, expiresAt } = generateResetToken();


  await prisma.superAdmin.update({
    where: { id: admin.id },
    data: {
      resetToken: hash,
      resetTokenExpiry: expiresAt,
    },
  });


  try {
    await sendPasswordResetEmail(normalizedEmail, plainToken, "SUPERADMIN");
  } catch (err) {
    console.error("[forgotPassword:SRAdmin] Email send failed:", err.message);
  }


  logAuth({
    actorId: admin.id,
    actorType: "SUPER_ADMIN",
    actorEmail: normalizedEmail,
    action: "PASSWORD_RESET_REQUESTED",
    description: "Password reset link requested",
    ipAddress: ip,
    userAgent,
  });


  return { message: genericMessage };
};


// -----------------------------------------------------------
// 6. RESET PASSWORD  (ends ALL of this admin's sessions)
// -----------------------------------------------------------
export const resetPasswordService = async ({
  token,
  newPassword,
  ip,
  userAgent,
}) => {
  const hashedToken = hashResetToken(token);


  const admin = await prisma.superAdmin.findFirst({
    where: {
      resetToken: hashedToken,
      resetTokenExpiry: { gt: new Date() },
    },
    select: { id: true, email: true },
  });


  if (!admin) {
    throw new AuthError("Invalid or expired reset token", 400);
  }


  const hashedPassword = await hashPassword(newPassword);
  const now = new Date();


  // Password change and session revoke commit together.
  const revoked = await prisma.$transaction(
    async (tx) => {
      await tx.superAdmin.update({
        where: { id: admin.id },
        data: {
          password: hashedPassword,
          resetToken: null,
          resetTokenExpiry: null,
        },
      });
      return revokeSessions(
        tx,
        SCOPE.admin(admin.id),
        REVOKE_REASON.PASSWORD_CHANGED,
        { now },
      );
    },
    { maxWait: 5000, timeout: 10000 },
  );
  await revoked.purge();


  logAuth({
    actorId: admin.id,
    actorType: "SUPER_ADMIN",
    actorEmail: admin.email,
    action: "PASSWORD_RESET_COMPLETED",
    description: "Password successfully reset",
    ipAddress: ip,
    userAgent,
  });


  return { message: "Password has been reset successfully. Please log in." };
};
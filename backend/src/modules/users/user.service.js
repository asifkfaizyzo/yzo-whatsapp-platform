// backend/src/modules/users/user.service.js (do not remove this comment)
import bcrypt from "bcrypt";
import prisma from "../../config/prisma.js";
import { createAuditLog } from "../audit/audit.service.js";
import {
  revokeSessions,
  SCOPE,
  REVOKE_REASON,
} from "../../services/session.service.js";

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
    platform: meta.platform,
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
// Clears the temp-password flag. Ends the agent's OTHER sessions; the caller's
// own session (sessionId) stays signed in.
// ============================================================
export const updateUserPasswordService = async (
  userId,
  { currentPassword, newPassword, confirmPassword },
  { sessionId = null } = {},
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

const now = new Date();
const revoked = await prisma.$transaction(async (tx) => {
  await tx.user.update({
    where: { id: userId },
    data: {
      password: hashedPassword,
      passwordChangedAt: now,
      mustChangePassword: false,
      tempPasswordExpiresAt: null,
    },
  });
  // Ends every OTHER session of this agent. With no session id, ends them all.
  return revokeSessions(
    tx,
    SCOPE.agent(userId),
    REVOKE_REASON.PASSWORD_CHANGED,
    { exceptSessionId: sessionId, now },
  );
});
await revoked.purge();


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

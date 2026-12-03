// backend/src/modules/tenant/users/tenant.users.service.js (do not remove this comment)
import bcrypt from "bcrypt";
import prisma from "../../../config/prisma.js";
import {
  generateAccessToken,
  generateRefreshToken,
} from "../../auth/jwt.service.js";
import { saveRefreshToken } from "../../auth/refreshToken.service.js";
import { checkLimitAccess } from "../../../lib/plan.limits.js";
import { createAuditLog } from "../../audit/audit.service.js";
import {
  buildPasswordResetLink,
  generateResetToken,
  getResetTokenExpiry,
  sendPasswordResetEmail,
} from "../../auth/email.service.js";
import {
  PASSWORD_CHANGE_APPROVAL_HOURS,
  getPasswordChangeState,
} from "../../auth/password.service.js";

export const createUserService = async (data, tenantId) => {
  const { name, email, password } = data;

  if (!name || !email || !password) {
    throw new Error("Name, email and password are required");
  }

  const limitCheck = await checkLimitAccess(tenantId, "maxAgents");
  if (!limitCheck.allowed) {
    throw new Error(limitCheck.message);
  }
  console.log(data);

  if (!tenantId) {
    throw new Error("Tenant ID is required");
  }
  console.log("checking emails");

  const [emailExistsInTenant, emailExistsInUser, emailExistsInSuperAdmin] =
    await Promise.all([
      prisma.tenant.findUnique({ where: { email } }),
      prisma.user.findUnique({ where: { email } }),
      prisma.superAdmin.findUnique({ where: { email } }),
    ]);

  if (emailExistsInTenant || emailExistsInUser || emailExistsInSuperAdmin) {
    throw new Error("Email is already registered on the platform");
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  console.log("creating user");

  const user = await prisma.user.create({
    data: { name, email, password: hashedPassword, tenantId, isActive: true },
  });

  const accessToken = generateAccessToken({
    id: user.id,
    email: user.email,
    tenantId: user.tenantId,
    type: "USER",
  });

  const refreshToken = generateRefreshToken({
    id: user.id,
    tenantId: user.tenantId,
    type: "USER",
  });

  await saveRefreshToken({ token: refreshToken, userId: user.id });

  const { password: _, ...safeUser } = user;
  console.log("return response");

  return {
    message: "User created successfully",
    user: {
      id: safeUser.id,
      name: safeUser.name,
      email: safeUser.email,
      tenantId: safeUser.tenantId,
      type: "USER",
    },
    accessToken,
    refreshToken,
  };
};

export const getUsersByTenantService = async (tenantId) => {
  if (!tenantId) {
    throw new Error("Tenant ID is required");
  }

    const users = await prisma.user.findMany({
    where: { tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
      passwordChangeRequested: true,
      passwordChangeRequestedAt: true,
      passwordChangeApprovedAt: true,
      forgotPasswordRequested: true,
      forgotPasswordRequestedAt: true,
      forgotPasswordEmailSentAt: true,
      forgotPasswordEmailError: true,
      assignedContacts: { select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const usersWithPasswordState = users.map((user) => ({
    ...user,
    assignedContactCount: user.assignedContacts.length,
    ...getPasswordChangeState(user),
    forgotPasswordLinkAvailable: Boolean(user.forgotPasswordEmailError),
  }));

  return {
    message: "Users fetched successfully",
    count: users.length,
    users: usersWithPasswordState,
  };
};

export const getUserByIdService = async (userId, tenantId) => {
  if (!userId) throw new Error("User ID is required");
  if (!tenantId) throw new Error("Tenant ID is required");

  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) throw new Error("User not found");

  return { message: "User fetched successfully", user };
};

export const updateUserByIdService = async (userId, tenantId, data) => {
  if (!userId) throw new Error("User ID is required");
  if (!tenantId) throw new Error("Tenant ID is required");

  const existingUser = await prisma.user.findFirst({
    where: { id: userId, tenantId },
  });

  if (!existingUser) throw new Error("User not found");

  const updateData = {};

  if (data.name) updateData.name = data.name;

  if (data.email) {
    const emailExists = await prisma.user.findFirst({
      where: { email: data.email, id: { not: userId } },
    });
    if (emailExists) throw new Error("Email already in use");
    updateData.email = data.email;
  }

  if (typeof data.isActive === "boolean") {
    if (data.isActive === true && !existingUser.isActive) {
      const limitCheck = await checkLimitAccess(tenantId, "maxAgents");
      if (!limitCheck.allowed) throw new Error(limitCheck.message);
    }
    updateData.isActive = data.isActive;
  }

  if (Object.keys(updateData).length === 0) {
    throw new Error("No valid fields to update");
  }

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: updateData,
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      tenantId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return { message: "User updated successfully", user: updatedUser };
};

export const deactivateUserByIdService = async (userId, tenantId) => {
  if (!userId) throw new Error("User ID is required");
  if (!tenantId) throw new Error("Tenant ID is required");

  const existingUser = await prisma.user.findFirst({
    where: { id: userId, tenantId },
  });

  if (!existingUser) throw new Error("User not found");
  if (!existingUser.isActive) throw new Error("User is already deactivated");

  const deactivatedUser = await prisma.user.update({
    where: { id: userId },
    data: { isActive: false },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      tenantId: true,
      updatedAt: true,
    },
  });

  await prisma.refreshToken.deleteMany({ where: { userId } });

  return { message: "User deactivated successfully", user: deactivatedUser };
};

export const reactivateUserByIdService = async (userId, tenantId) => {
  if (!userId) throw new Error("User ID is required");
  if (!tenantId) throw new Error("Tenant ID is required");

  const limitCheck = await checkLimitAccess(tenantId, "maxAgents");
  if (!limitCheck.allowed) throw new Error(limitCheck.message);

  const existingUser = await prisma.user.findFirst({
    where: { id: userId, tenantId },
  });

  if (!existingUser) throw new Error("User not found");
  if (existingUser.isActive) throw new Error("User is already active");

  const reactivatedUser = await prisma.user.update({
    where: { id: userId },
    data: { isActive: true },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      tenantId: true,
      updatedAt: true,
    },
  });

  return { message: "User reactivated successfully", user: reactivatedUser };
};

export const deleteUserByIdService = async (
  userId,
  tenantId,
  reassignToUserId = null,
) => {
  if (!userId) throw new Error("User ID is required");
  if (!tenantId) throw new Error("Tenant ID is required");

  const existingUser = await prisma.user.findFirst({
    where: { id: userId, tenantId },
  });

  if (!existingUser) throw new Error("User not found");

  let targetUser = null;
  if (reassignToUserId) {
    if (reassignToUserId === userId) {
      throw new Error("Cannot reassign contacts to the agent being deleted");
    }

    targetUser = await prisma.user.findFirst({
      where: { id: reassignToUserId, tenantId, isActive: true },
    });

    if (!targetUser) {
      throw new Error("Target agent for reassignment not found or inactive");
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.userTagMapping.deleteMany({ where: { userId } });
    await tx.ticket.updateMany({ where: { userId }, data: { userId: null } });
    await tx.ticketMessage.updateMany({
      where: { userId },
      data: { userId: null },
    });

    // Reassign or unassign contacts
    await tx.contact.updateMany({
      where: { assignedTo: userId, tenantId },
      data: {
        assignedTo: targetUser ? targetUser.id : null,
        assignedAt: targetUser ? new Date() : null,
      },
    });

    // Reassign or unassign conversations
    await tx.conversation.updateMany({
      where: { assignedTo: userId, tenantId },
      data: {
        assignedTo: targetUser ? targetUser.id : null,
      },
    });

    await tx.refreshToken.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId } });
  });

    // Audit log for agent deletion
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, email: true, tenantName: true },
  });

  await createAuditLog({
    actorId: tenant?.id || tenantId,
    actorType: "TENANT",
    actorName: tenant?.tenantName || "Tenant Admin",
    actorEmail: tenant?.email || "",
    action: "USER_DELETED",
    module: "USER",
    description: targetUser
      ? `Agent "${existingUser.name}" deleted and contacts reassigned to "${targetUser.name}"`
      : `Agent "${existingUser.name}" deleted and contacts moved to unassigned`,
    targetId: existingUser.id,
    targetType: "USER",
    targetName: existingUser.name,
    tenantId,
    metadata: {
      reassignedTo: targetUser ? targetUser.id : null,
      reassignedToName: targetUser ? targetUser.name : null,
    },
  });

  return {
    message: targetUser
      ? `Agent deleted successfully and contacts reassigned to ${targetUser.name}`
      : "Agent deleted successfully and contacts moved to unassigned",
  };
};

const getTenantActor = async (tenantId) => {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, email: true },
  });

  return {
    type: "TENANT",
    id: tenant?.id || tenantId,
    email: tenant?.email || null,
  };
};

export const approvePasswordChangeService = async (userId, tenantId) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
    },
  });

  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  if (!user.isActive) {
    throw new Error("Cannot approve password change for an inactive user");
  }

  const approvedAt = new Date();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordChangeRequested: false,
      passwordChangeRequestedAt: null,
      passwordChangeApprovedAt: approvedAt,
    },
  });

  const actor = await getTenantActor(tenantId);
  await createAuditLog({
    actor,
    action: "USER_PASSWORD_CHANGE_APPROVED",
    target: { type: "USER", id: user.id, email: user.email },
    metadata: {
      tenantId,
      approvedAt: approvedAt.toISOString(),
      validHours: PASSWORD_CHANGE_APPROVAL_HOURS,
    },
  });

  const state = getPasswordChangeState({
    passwordChangeRequested: false,
    passwordChangeApprovedAt: approvedAt,
  });

  return {
    message: `Password change approved for ${user.name}. They can update their password in Settings for the next ${PASSWORD_CHANGE_APPROVAL_HOURS} hours.`,
    userId: user.id,
    email: user.email,
    name: user.name,
    ...state,
  };
};

export const rejectPasswordChangeService = async (userId, tenantId) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { id: true, name: true, email: true },
  });

  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordChangeRequested: false,
      passwordChangeRequestedAt: null,
      passwordChangeApprovedAt: null,
    },
  });

  const actor = await getTenantActor(tenantId);
  await createAuditLog({
    actor,
    action: "USER_PASSWORD_CHANGE_REJECTED",
    target: { type: "USER", id: user.id, email: user.email },
    metadata: { tenantId },
  });

  return {
    message: "Password change request rejected.",
    userId: user.id,
  };
};

export const approveForgotPasswordService = async (userId, tenantId) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
    },
  });

  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  if (!user.isActive) {
    throw new Error("Cannot reset password for an inactive user");
  }

  const resetToken = generateResetToken();
  const expiresAt = getResetTokenExpiry();

    await prisma.$transaction([
    prisma.passwordReset.deleteMany({
      where: { email: user.email },
    }),
    prisma.passwordReset.create({
      data: {
        email: user.email,
        token: resetToken,
        expiresAt,
      },
    }),
  ]);

  const resetLink = buildPasswordResetLink(resetToken, "USER");
  let emailSent = false;
  let emailError = null;
  let emailSentAt = null;

  try {
    await sendPasswordResetEmail(user.email, resetToken, "USER");
    emailSent = true;
    emailSentAt = new Date();
  } catch (err) {
    emailError = err.message || "Failed to send password reset email";
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      forgotPasswordRequested: false,
      forgotPasswordRequestedAt: null,
      forgotPasswordEmailSentAt: emailSent ? emailSentAt : null,
      forgotPasswordEmailError: emailError,
    },
  });

  const actor = await getTenantActor(tenantId);
  await createAuditLog({
    actor,
    action: "USER_FORGOT_PASSWORD_APPROVED",
    target: { type: "USER", id: user.id, email: user.email },
    metadata: {
      tenantId,
      emailSent,
      ...(emailError ? { emailError } : {}),
    },
  });

  return {
    message: emailSent
      ? `Reset email sent to ${user.email}`
      : "Could not send reset email. Copy the reset link and share it with the agent.",
    userId: user.id,
    email: user.email,
    name: user.name,
    emailSent,
    emailSentAt,
    forgotPasswordLinkAvailable: !emailSent,
    ...(emailSent ? {} : { resetLink }),
  };
};

export const rejectForgotPasswordService = async (userId, tenantId) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { id: true, name: true, email: true },
  });

  if (!user) {
    throw new Error("User not found or unauthorized");
  }

    await prisma.$transaction([
    prisma.passwordReset.deleteMany({
      where: { email: user.email },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        forgotPasswordRequested: false,
        forgotPasswordRequestedAt: null,
        forgotPasswordEmailError: null,
      },
    }),
  ]);

  const actor = await getTenantActor(tenantId);
  await createAuditLog({
    actor,
    action: "USER_FORGOT_PASSWORD_REJECTED",
    target: { type: "USER", id: user.id, email: user.email },
    metadata: { tenantId },
  });

  return {
    message: "Password reset request rejected.",
    userId: user.id,
  };
};

export const getForgotPasswordLinkService = async (userId, tenantId) => {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      forgotPasswordEmailError: true,
    },
  });

  if (!user) {
    throw new Error("User not found or unauthorized");
  }

  if (!user.isActive) {
    throw new Error("Cannot generate reset link for an inactive user");
  }

  if (!user.forgotPasswordEmailError) {
    throw new Error(
      "Direct reset link is only available when reset email delivery fails",
    );
  }
    const existingReset = await prisma.passwordReset.findFirst({
    where: {
      email: user.email,
      isUsed: false,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (existingReset) {
    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      resetLink: buildPasswordResetLink(existingReset.token, "USER"),
      expiresAt: existingReset.expiresAt,
    };
  }

  const resetToken = generateResetToken();
  const expiresAt = getResetTokenExpiry();

  await prisma.$transaction([
    prisma.passwordReset.deleteMany({
      where: { email: user.email },
    }),
    prisma.passwordReset.create({
      data: {
        email: user.email,
        token: resetToken,
        expiresAt,
      },
    }),
  ]);

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    resetLink: buildPasswordResetLink(resetToken, "USER"),
    expiresAt,
  };
};

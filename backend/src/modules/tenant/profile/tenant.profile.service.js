// backend/src/modules/tenant/profile/tenant.profile.service.js (do not remove this comment)
import fs from "fs";
import prisma from "../../../config/prisma.js";
import { hashPassword, comparePassword } from "../../../utils/hash.js";
import {
  AuthError,
  ACCESS_CODES,
  auditEvent,
} from "../../../lib/access/index.js";
import {
  revokeSessions,
  SCOPE,
  REVOKE_REASON,
} from "../../../services/session.service.js";


export const updateTenantPasswordService = async (
  tenantId,
  { currentPassword, newPassword, confirmPassword },
  meta = {},
) => {
  if (!newPassword || !confirmPassword) {
    throw new AuthError("New password and confirm password are required", 400);
  }
  if (newPassword !== confirmPassword) {
    throw new AuthError("Passwords do not match", 400);
  }
  if (newPassword.length < 8) {
    throw new AuthError("Password must be at least 8 characters long", 400);
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
  });

  if (!tenant || tenant.deletedAt || tenant.accountStatus === "DELETED") {
    throw AuthError.fromCode(ACCESS_CODES.NOT_FOUND, "Tenant not found");
  }

  if (tenant.password) {
    if (!currentPassword) {
      throw new AuthError(
        "Current password is required to change password",
        400,
      );
    }
    const isPasswordMatch = await comparePassword(
      currentPassword,
      tenant.password,
    );
    if (!isPasswordMatch) {
      throw new AuthError("Incorrect current password", 400);
    }
  }

  const hashedPassword = await hashPassword(newPassword);
  const now = new Date();

// The password change and the session revoke happen together. The caller's
// own session (meta.sessionId, set by the controller) survives; every other
// session of this owner ends. Without a session id all of them end.
let revoked = null;
await prisma.$transaction(async (tx) => {
  await tx.tenant.update({
    where: { id: tenantId },
    data: {
      password: hashedPassword,
      mustChangePassword: false,
      tempPasswordEnc: null,
      tempPasswordExpiresAt: null,
      passwordChangedAt: now,
    },
  });

  revoked = await revokeSessions(
    tx,
    SCOPE.owner(tenantId),
    REVOKE_REASON.PASSWORD_CHANGED,
    { exceptSessionId: meta.sessionId || null, now },
  );
});
await revoked.purge();


  await auditEvent({
    actor: {
      id: tenant.id,
      type: "TENANT",
      name: tenant.tenantName || tenant.email,
      email: tenant.email,
    },
    action: "PASSWORD_CHANGED",
    module: "AUTH",
    description: `Tenant "${tenant.tenantName}" changed their password`,
    tenantId: tenant.id,
    targetId: tenant.id,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
  });

  return { message: "Password updated successfully" };
};

export const uploadTenantLogoService = async (tenantId, file) => {
  if (!tenantId) throw new AuthError("Tenant ID is required", 400);
  if (!file) throw new AuthError("No file uploaded", 400);

  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant || tenant.deletedAt)
    throw AuthError.fromCode(ACCESS_CODES.NOT_FOUND, "Tenant not found");

  if (tenant.logo) {
    try {
      const oldLogoPath = tenant.logo.replace(/^\/+/, "");
      if (fs.existsSync(oldLogoPath)) {
        fs.unlinkSync(oldLogoPath);
      }
    } catch (err) {
      console.warn("Failed to delete old logo:", err.message);
    }
  }

  const logoUrl = `/${file.path.replace(/\\/g, "/")}`;

  const updatedTenant = await prisma.tenant.update({
    where: { id: tenantId },
    data: { logo: logoUrl },
    select: { id: true, tenantName: true, logo: true },
  });

  return {
    message: "Logo uploaded successfully",
    data: { logoUrl: updatedTenant.logo, tenant: updatedTenant },
  };
};

export const deleteTenantLogoService = async (tenantId) => {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant || tenant.deletedAt)
    throw AuthError.fromCode(ACCESS_CODES.NOT_FOUND, "Tenant not found");
  if (!tenant.logo) throw new AuthError("No logo to delete", 400);

  try {
    const logoPath = tenant.logo.replace(/^\/+/, "");
    if (fs.existsSync(logoPath)) {
      fs.unlinkSync(logoPath);
    }
  } catch (err) {
    console.warn("Failed to delete logo file:", err.message);
  }

  await prisma.tenant.update({
    where: { id: tenantId },
    data: { logo: null },
  });

  return { message: "Logo removed successfully" };
};

/**
 * Self-serve profile update for the authenticated tenant.
 * Note: email, username, and account status fields are strictly forbidden here.
 */
export const updateTenantByIdService = async (
  tenantId,
  data,
  actor = null,
  meta = {},
) => {
  if (!tenantId) throw new AuthError("Tenant ID is required", 400);

  const existingTenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
  });

  if (
    !existingTenant ||
    existingTenant.deletedAt ||
    existingTenant.accountStatus === "DELETED"
  ) {
    throw AuthError.fromCode(ACCESS_CODES.NOT_FOUND, "Tenant not found");
  }

  const updateData = {};
  if (data.tenantName !== undefined) updateData.tenantName = data.tenantName;
  if (data.firstName !== undefined) updateData.firstName = data.firstName;
  if (data.lastName !== undefined) updateData.lastName = data.lastName;
  if (data.phone !== undefined) updateData.phone = data.phone;
  if (data.address !== undefined) updateData.address = data.address;
  if (data.websiteUrl !== undefined) updateData.websiteUrl = data.websiteUrl;
  if (data.industry !== undefined) updateData.industry = data.industry;
  if (data.companySize !== undefined) updateData.companySize = data.companySize;
  if (data.country !== undefined) updateData.country = data.country;
  if (data.useCase !== undefined) updateData.useCase = data.useCase;
  if (data.timezone !== undefined) updateData.timezone = data.timezone;
  if (data.logo !== undefined) updateData.logo = data.logo;

  if (Object.keys(updateData).length === 0) {
    throw new AuthError("No valid fields to update", 400);
  }

  const updatedTenant = await prisma.tenant.update({
    where: { id: tenantId },
    data: updateData,
    select: {
      id: true,
      tenantName: true,
      firstName: true,
      lastName: true,
      email: true,
      username: true,
      phone: true,
      address: true,
      websiteUrl: true,
      industry: true,
      companySize: true,
      country: true,
      useCase: true,
      timezone: true,
      logo: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const changedFields = Object.keys(updateData).reduce((acc, key) => {
    acc[key] = {
      from: existingTenant[key] ?? null,
      to: updateData[key],
    };
    return acc;
  }, {});

  await auditEvent({
    actor: {
      id: existingTenant.id,
      type: "TENANT",
      name: existingTenant.tenantName || existingTenant.email,
      email: existingTenant.email,
    },
    action: "TENANT_UPDATED",
    module: "TENANT",
    description: `Tenant "${existingTenant.tenantName}" updated their profile`,
    tenantId: existingTenant.id,
    targetId: existingTenant.id,
    targetType: "Tenant",
    targetName: existingTenant.tenantName,
    ipAddress: meta.ipAddress || null,
    userAgent: meta.userAgent || null,
    metadata: { changedFields },
  });

  return { message: "Tenant updated successfully", tenant: updatedTenant };
};

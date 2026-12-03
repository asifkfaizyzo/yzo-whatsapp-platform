// backend/src/modules/superadmin/tenant/sradmin.tenant.write.service.js (do not remove this comment)
import { AuditAction } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import logger from "../../../config/logger.js";
import { hashPassword } from "../../../utils/hash.js";
import {
  validateUsernameFormat,
  isUsernameAvailable,
} from "../../../utils/username.js";
import {
  generateTempPassword,
  decryptTempPasswordStrict,
} from "../../../lib/tempPassword.js";
import {
  AuthError,
  ACCESS_CODES,
  ONBOARDING,
  ACCOUNT,
  CREATED_VIA,
  auditEvent,
  getAccessSettings,
  runInTx,
  lockTenant,
  cascadeAccountDelete,
  canonicalEmail,
} from "../../../lib/access/index.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import { eraseTenantWorkspaceData } from "../../../utils/tenantDeletion.js";
import {
  revokeSessions,
  SCOPE,
  REVOKE_REASON,
} from "../../../services/session.service.js";
import { sendTempPasswordEmail } from "../../email/index.js";
import { getTenantByIdService } from "./sradmin.tenant.service.js";
import { archiveCustomPlansForTenant } from "../plans/sradmin.plans.service.js";
import { assignPlanService } from "../subscriptions/sradmin.subscriptions.service.js";

const conflict = (field, message) =>
  new AuthError(message, 409, "CONFLICT", [{ field, message }]);

const notFound = (what = "Tenant") =>
  AuthError.fromCode(ACCESS_CODES.NOT_FOUND, `${what} not found`);

async function emailTaken(email) {
  const [t, u, s] = await Promise.all([
    prisma.tenant.findUnique({ where: { email }, select: { id: true } }),
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.superAdmin.findUnique({ where: { email }, select: { id: true } }),
  ]);
  return Boolean(t || u || s);
}

function audit({ actor, action, description, tenantId, targetId, targetType, targetName, meta, metadata }) {
  return auditEvent({
    actor,
    action,
    module: "TENANT",
    description,
    tenantId,
    targetId,
    targetType,
    targetName,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
    metadata,
  });
}

// ---------------------------------------------------------------------------
// CREATE TENANT (B4b-1)
// ---------------------------------------------------------------------------

export async function createTenantService(input, actor, meta = {}) {
  const username = input.username.toLowerCase();
  const formatErr = validateUsernameFormat(username);
  if (formatErr) throw new AuthError(formatErr, 422, "INVALID_ARGUMENT", [{ field: "username", message: formatErr }]);

  if (await emailTaken(input.email)) throw conflict("email", "This email address is already in use.");
  const avail = await isUsernameAvailable(username, { includeSuperAdmin: true });
  if (!avail) throw conflict("username", "This username is already taken.");

  const generated = input.passwordMode === "GENERATE";
  const plaintext = generated ? generateTempPassword(14) : input.password;
  const passwordHash = await hashPassword(plaintext);

  const settings = await getAccessSettings({});
  const validityDays = Number(settings.tempPasswordValidityDays || 7);
  const now = new Date();
  const tempPasswordExpiresAt = new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

  const tenant = await prisma.tenant.create({
    data: {
      username,
      email: input.email,
      tenantName: input.tenantName,
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      phone: input.phone,
      country: input.country,
      timezone: input.timezone?.trim() || "Asia/Kolkata",
      industry: input.industry?.trim() || null,
      companySize: input.companySize?.trim() || null,
      websiteUrl: input.websiteUrl?.trim() || null,
      address: input.address?.trim() || null,
      useCase: input.useCase?.trim() || null,
      password: passwordHash,
      onboardingStatus: ONBOARDING.ONBOARDING,
      accountStatus: ACCOUNT.ACTIVE,
      createdVia: CREATED_VIA.ADMIN,
      onboardingStep: 6,
      isEmailVerified: true,
      mustChangePassword: true,
      tempPasswordEnc: plaintext,
      tempPasswordExpiresAt,
      subscription: {
        create: {
          subscriptionStatus: "NONE",
        },
      },
    },
    select: { id: true, tenantName: true, email: true, username: true },
  });

  await audit({
    actor,
    action: AuditAction.TENANT_CREATED,
    description: `Created tenant "${tenant.tenantName}" (@${tenant.username})`,
    tenantId: tenant.id,
    targetId: tenant.id,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {
      createdVia: "ADMIN",
      email: tenant.email,
      username: tenant.username,
      firstName: input.firstName,
      lastName: input.lastName,
      country: input.country,
      phone: input.phone,
      passwordMode: input.passwordMode,
      tempPasswordExpiresAt,
    },
  });

  let welcomeQueued = false;
  if (input.sendWelcomeEmail) {
    welcomeQueued = await sendTempPasswordEmail({
      email: tenant.email,
      tenantName: tenant.tenantName,
      username: tenant.username,
      tempPassword: plaintext,
      expiresAt: tempPasswordExpiresAt,
      reissued: false,
    });
  }

  let planAssignment = { requested: false };
  if (input.planAssignment) {
    const mode = input.planAssignment.assignmentMode;
    try {
      const result = await assignPlanService(
        tenant.id,
        input.planAssignment,
        { id: actor?.id, name: actor?.name ?? actor?.email ?? null, email: actor?.email ?? null },
        meta,
      );
      planAssignment = {
        requested: true,
        applied: true,
        assignmentMode: mode,
        activated: result.activated,
        warnings: result.warnings ?? [],
      };
    } catch (err) {
      logger.warn("[sradmin.tenant.write] plan assignment after tenant creation failed", {
        tenantId: tenant.id,
        assignmentMode: mode,
        error: err?.message,
      });
      planAssignment = {
        requested: true,
        applied: false,
        assignmentMode: mode,
        error: { message: err?.message ?? "Plan assignment failed", code: err?.code ?? null },
      };
    }
  }

  const detailed = await getTenantByIdService(tenant.id);

  return {
    tenant: detailed,
    credentials: {
      mode: input.passwordMode,
      tempPassword: generated ? plaintext : null,
      expiresAt: tempPasswordExpiresAt,
    },
    welcomeEmail: {
      requested: input.sendWelcomeEmail,
      queued: welcomeQueued,
    },
    planAssignment,
  };
}

// ---------------------------------------------------------------------------
// REVEAL / REGENERATE TEMP PASSWORD (B4b-1)
// ---------------------------------------------------------------------------

export async function revealTempPasswordService(tenantId, actor, meta = {}) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      tenantName: true,
      mustChangePassword: true,
      tempPasswordEnc: true,
      tempPasswordExpiresAt: true,
      accountStatus: true,
      deletedAt: true,
    },
  });

  if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED) {
    throw notFound();
  }
  if (!tenant.mustChangePassword || !tenant.tempPasswordEnc) {
    throw new AuthError("No temporary password is active for this tenant.", 409, "NO_TEMP_PASSWORD");
  }

  const now = new Date();
  if (tenant.tempPasswordExpiresAt && tenant.tempPasswordExpiresAt.getTime() <= now.getTime()) {
    throw new AuthError("The temporary password has expired.", 409, "TEMP_PASSWORD_EXPIRED");
  }

  const plaintext = decryptTempPasswordStrict(tenant.tempPasswordEnc);
  if (!plaintext) {
    throw new AuthError("The temporary password could not be decrypted.", 409, "TEMP_PASSWORD_UNREADABLE");
  }

  await audit({
    actor,
    action: AuditAction.TEMP_PASSWORD_REVEALED,
    description: `Revealed temporary password for tenant "${tenant.tenantName}"`,
    tenantId: tenant.id,
    targetId: tenant.id,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {},
  });

  return {
    tempPassword: plaintext,
    expiresAt: tenant.tempPasswordExpiresAt,
  };
}

export async function regenerateTempPasswordService(tenantId, input, actor, meta = {}) {
  const generated = input.passwordMode === "GENERATE";
  const plaintext = generated ? generateTempPassword(14) : input.password;
  const passwordHash = await hashPassword(plaintext);

  const settings = await getAccessSettings({});
  const validityDays = Number(settings.tempPasswordValidityDays || 7);
  const now = new Date();
  const tempPasswordExpiresAt = new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

  let revoked = null;
  const tenant = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        tenantName: true,
        email: true,
        username: true,
        mustChangePassword: true,
        accountStatus: true,
        deletedAt: true,
      },
    });

    if (!t || t.deletedAt || t.accountStatus === ACCOUNT.DELETED) {
      throw notFound();
    }
    if (!t.mustChangePassword) {
      throw new AuthError(
        "Cannot regenerate temporary password: the tenant has already set their permanent password.",
        409,
        "PASSWORD_ALREADY_SET",
      );
    }

    await tx.tenant.update({
      where: { id: tenantId },
      data: {
        password: passwordHash,
        tempPasswordEnc: plaintext,
        tempPasswordExpiresAt,
      },
    });

    // The password just changed: the owner's sessions end, in the same transaction.
    revoked = await revokeSessions(
      tx,
      SCOPE.owner(tenantId),
      REVOKE_REASON.PASSWORD_CHANGED,
      { now },
    );

    return t;
  });

  await audit({
    actor,
    action: AuditAction.TEMP_PASSWORD_REGENERATED,
    description: `Regenerated temporary password for tenant "${tenant.tenantName}"`,
    tenantId: tenant.id,
    targetId: tenant.id,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {
      passwordMode: input.passwordMode,
      tempPasswordExpiresAt,
      emailSent: input.sendEmail,
    },
  });

  if (revoked) await revoked.purge();

  let emailQueued = false;
  if (input.sendEmail) {
    emailQueued = await sendTempPasswordEmail({
      email: tenant.email,
      tenantName: tenant.tenantName,
      username: tenant.username,
      tempPassword: plaintext,
      expiresAt: tempPasswordExpiresAt,
      reissued: true,
    });
  }

  return {
    credentials: {
      mode: input.passwordMode,
      tempPassword: generated ? plaintext : null,
      expiresAt: tempPasswordExpiresAt,
    },
    email: {
      requested: input.sendEmail,
      queued: emailQueued,
    },
  };
}

// ---------------------------------------------------------------------------
// STRICT EDIT TENANT (B4d)
// ---------------------------------------------------------------------------

export async function updateTenantService(tenantId, data, actor, meta = {}) {
  const now = new Date();

  const { updated, changedFields } = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const existing = await tx.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!existing || existing.deletedAt || existing.accountStatus === ACCOUNT.DELETED) {
      throw notFound();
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
      throw new AuthError("No valid fields to update", 422, "INVALID_ARGUMENT");
    }

    const changed = Object.keys(updateData).reduce((acc, key) => {
      acc[key] = { from: existing[key] ?? null, to: updateData[key] };
      return acc;
    }, {});

    const res = await tx.tenant.update({
      where: { id: tenantId },
      data: updateData,
    });

    return { updated: res, changedFields: changed };
  });

  await audit({
    actor,
    action: AuditAction.TENANT_UPDATED,
    description: `Updated profile details for tenant "${updated.tenantName}"`,
    tenantId,
    targetId: tenantId,
    targetType: "Tenant",
    targetName: updated.tenantName,
    meta,
    metadata: { changedFields },
  });

  return await getTenantByIdService(tenantId);
}

// ---------------------------------------------------------------------------
// TWO-PHASE DELETE PIPELINE (B4d)
// ---------------------------------------------------------------------------

export async function deleteTenantService(tenantId, { confirmName }, actor, meta = {}) {
  const now = new Date();

  // Session purges to run after the transaction commits.
  const purges = [];

  // Load basic tenant info
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      tenantName: true,
      email: true,
      username: true,
      googleId: true,
      facebookId: true,
      onboardingStatus: true,
      accountStatus: true,
      deletedAt: true,
    },
  });

  if (!tenant || tenant.deletedAt || tenant.accountStatus === ACCOUNT.DELETED) {
    throw notFound();
  }

  // Enforce typed confirmation ([D31])
  const expectedName = (tenant.tenantName || tenant.email || "").trim().toLowerCase();
  const givenName = (confirmName || "").trim().toLowerCase();
  if (givenName !== expectedName) {
    throw new AuthError(
      `Confirmation name does not match. Expected "${tenant.tenantName || tenant.email}".`,
      422,
      "CONFIRMATION_MISMATCH",
      [{ field: "confirmName", message: "Name mismatch" }],
    );
  }

  // Branch 1: Hard-delete only for PENDING tenants with NO billing rows
  const [paymentsCount, invoicesCount] = await Promise.all([
    prisma.payment.count({ where: { tenantId } }),
    prisma.invoice.count({ where: { tenantId } }),
  ]);

  const canHardDelete =
    tenant.onboardingStatus === ONBOARDING.PENDING &&
    paymentsCount === 0 &&
    invoicesCount === 0;

  if (canHardDelete) {
    // Erase first. If any step fails nothing has been deleted yet, so the admin
    // can simply retry; every erase step is safe to run again.
    const hardErase = await eraseTenantWorkspaceData(tenantId);
    const hardFailed = hardErase?.failedSteps ?? [];
    if (hardFailed.length > 0) {
      throw new AuthError(
        "Some workspace data could not be erased, so the tenant was not deleted. Try again.",
        500,
        "ERASE_FAILED",
        hardFailed.map((step) => ({ field: step, message: "Erase step failed" })),
      );
    }

    await runInTx(async (tx) => {
      await lockTenant(tx, tenantId);
      // End every session under the tenant first (cached sessions and sockets die),
      // then delete the rows. RefreshToken has no onDelete rule, so Prisma's default
      // SET NULL would otherwise leave orphan rows with no owner.
      const revokedHard = await revokeSessions(
        tx,
        SCOPE.tenant(tenantId),
        REVOKE_REASON.ACCOUNT_DELETED,
        { now },
      );
      purges.push(revokedHard.purge);
      await tx.refreshToken.deleteMany({
        where: { OR: [{ tenantId }, { user: { tenantId } }] },
      });
      await tx.user.deleteMany({ where: { tenantId } });
      await tx.tenantSubscription.deleteMany({ where: { tenantId } });
      // No orphan ACTIVE custom plan may outlive the tenant it was made for.
      await archiveCustomPlansForTenant(tenantId, { actorId: actor.id }, tx, now);
      await tx.tenant.delete({ where: { id: tenantId } });
    });

    await audit({
      actor,
      action: AuditAction.TENANT_DELETED,
      description: `Hard-deleted PENDING tenant "${tenant.tenantName}"`,
      tenantId: null,
      targetId: tenant.id,
      targetType: "Tenant",
      targetName: tenant.tenantName,
      meta,
      metadata: { hardDeleted: true, originalTenantId: tenant.id },
    });

    for (const purge of purges) await purge();

    return { success: true, message: "Tenant account permanently hard-deleted." };
  }

  // Branch 2: Two-phase soft delete
  // Phase 1 (Transactional): state, tombstones, agents, registry, sessions, custom plan
  const { cascade } = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);

    const c = await cascadeAccountDelete(tx, tenantId, { actorId: actor.id }, now);

    // 1. Tombstone all agents belonging to this tenant
    const agents = await tx.user.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, email: true, username: true },
    });

    for (const a of agents) {
      await tx.user.update({
        where: { id: a.id },
        data: {
          deletedAt: now,
          deletedEmail: a.email,
          deletedUsername: a.username,
          email: `deleted+${a.id}@deleted.invalid`,
          username: `deleted_${a.id}`,
          isActive: false,
          mustChangePassword: false,
          tempPasswordExpiresAt: null,
          pushToken: null,
          resetToken: null,
          resetTokenExpiry: null,
        },
      });
    }

    // Unassign tickets and conversations
    await tx.ticket.updateMany({ where: { tenantId }, data: { userId: null } });
    await tx.contact.updateMany({ where: { tenantId }, data: { assignedTo: null, assignedAt: null } });
    await tx.conversation.updateMany({ where: { tenantId }, data: { assignedTo: null } });

    // 2. Tombstone root Tenant record
    await tx.tenant.update({
      where: { id: tenantId },
      data: {
        deletedEmail: tenant.email,
        deletedUsername: tenant.username,
        deletedGoogleId: tenant.googleId,
        deletedFacebookId: tenant.facebookId,
        email: null,
        username: null,
        googleId: null,
        facebookId: null,
        phone: null,
        address: null,
        firstName: null,
        lastName: null,
        mustChangePassword: false,
        tempPasswordEnc: null,
        tempPasswordExpiresAt: null,
      },
    });

    // 3. Archive CUSTOM plan if one was assigned
    await archiveCustomPlansForTenant(tenantId, { actorId: actor.id }, tx, now);

    // 4. Record canonical email in trial registry if account was COMPLETED
    if (tenant.onboardingStatus === ONBOARDING.COMPLETED && tenant.email) {
      const cEmail = canonicalEmail(tenant.email);
      if (cEmail) {
        await tx.trialEmailRegistry.upsert({
          where: { email: cEmail },
          create: { email: cEmail, usedAt: now },
          update: { usedAt: now },
        });
      }
    }

    // 5. Clear merchant gateway secrets on TenantSubscription ([D25], [D32])
    await tx.tenantSubscription.updateMany({
      where: { tenantId },
      data: {
        razorpayAccountId: null,
        razorpayAccessToken: null,
        razorpayRefreshToken: null,
        razorpayTokenExpiresAt: null,
        razorpayWebhookId: null,
        razorpayKeyId: null,
        razorpayKeySecret: null,
        razorpayWebhookSecret: null,
        razorpayAccountStatus: "DISCONNECTED",
        razorpayKycStatus: "NOT_APPLICABLE",
        enableOnlinePayment: false,
      },
    });

    // 6. End every session under the tenant (owner + all agents).
    if (c.postCommit?.revokeSessionsForTenant !== false) {
      const revokedSoft = await revokeSessions(
        tx,
        SCOPE.tenant(tenantId),
        REVOKE_REASON.ACCOUNT_DELETED,
        { now },
      );
      purges.push(revokedSoft.purge);
    }

    return { cascade: c };
  });

  // Post-commit: kill cached sessions and sockets.
  for (const purge of purges) await purge();
  if (cascade.postCommit?.kickCancelWorker) {
    kickCancelWorker();
  }

  // Phase 2: Erase workspace operational tables.
  // contentErasedAt is stamped only when every step succeeded, so a half-erased
  // tenant is still found by the cleanup job (D21).
  const erase = await eraseTenantWorkspaceData(tenantId);
  const failedSteps = erase?.failedSteps ?? [];
  const erasePending = failedSteps.length > 0;

  if (!erasePending) {
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { contentErasedAt: new Date() },
    });
  }

  await audit({
    actor,
    action: AuditAction.TENANT_DELETED,
    description: `Soft-deleted and tombstoned tenant "${tenant.tenantName}"`,
    tenantId,
    targetId: tenant.id,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {
      mandatesCancelled: cascade.cancels.length,
      erasePending,
      failedSteps,
      previousAccountStatus: cascade.account.beforeAccount,
      previousOnboardingStatus: cascade.account.beforeOnboarding,
    },
  });

  if (erasePending) {
    return {
      success: true,
      erasePending: true,
      failedSteps,
      message:
        "Tenant account deleted. Some workspace data could not be erased yet and will be retried automatically.",
    };
  }

  return { success: true, message: "Tenant account deleted and workspace erased successfully." };
}
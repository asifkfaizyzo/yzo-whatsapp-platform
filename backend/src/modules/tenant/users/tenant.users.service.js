// backend/src/modules/tenant/users/tenant.users.service.js (do not remove this comment)
import prisma from "../../../config/prisma.js";
import { hashPassword } from "../../../utils/hash.js";
import {
  validateUsernameFormat,
  isUsernameAvailable,
} from "../../../utils/username.js";
import { checkLimitAccess } from "../../../lib/entitlements/access.js";
import {
  AuthError,
  ACCESS_CODES,
  ONBOARDING,
  ACCOUNT,
  auditEvent,
  getAccessSettings,
  runInTx,
  lockTenant,
} from "../../../lib/access/index.js";
import {
  revokeSessions,
  SCOPE,
  REVOKE_REASON,
} from "../../../services/session.service.js";

// -----------------------------------------------------------
// Agents managed by the account owner.
// - Agents exist only after the tenant is COMPLETED.
// - Seats count only ACTIVE agents; the seat check runs while the tenant row is
//   locked, so concurrent creates / reactivations cannot exceed the limit.
// - Create issues NO tokens and NO session. The owner types a temporary password;
//   the agent must change it on first login (valid for tempPasswordValidityDays).
// - Delete is a soft delete (tombstone); history keeps pointing at the agent row.
// - Deactivate and delete end that agent's session (session service), in the same
//   transaction as the change. Other users under the tenant are untouched.
// -----------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

const AGENT_SELECT = {
  id: true,
  name: true,
  username: true,
  email: true,
  isActive: true,
  tenantId: true,
  availabilityStatus: true,
  lastLoginAt: true,
  mustChangePassword: true,
  tempPasswordExpiresAt: true,
  createdAt: true,
  updatedAt: true,
};

const fail = (status, code, message, details = null) =>
  new AuthError(message, status, code, details);

const userNotFound = () => fail(404, ACCESS_CODES.NOT_FOUND, "User not found");

const requireIds = (userId, tenantId) => {
  if (!tenantId) {
    throw fail(401, ACCESS_CODES.INVALID_CREDENTIALS, "Tenant ID is required");
  }
  if (!userId) {
    throw fail(422, ACCESS_CODES.INVALID_ARGUMENT, "User ID is required");
  }
};

const shapeAgent = (user, now = new Date()) => ({
  ...user,
  tempPasswordExpired: Boolean(
    user.mustChangePassword &&
    user.tempPasswordExpiresAt &&
    new Date(user.tempPasswordExpiresAt).getTime() <= now.getTime(),
  ),
});

const audit = async (actor, meta, fields) => {
  try {
    await auditEvent({
      actor,
      module: "USER",
      targetType: "User",
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      ...fields,
    });
  } catch {
    // auditing never blocks the action
  }
};

// Email must be unique across Tenant, User and SuperAdmin (mirrors the unique indexes).
// Soft-deleted rows are included on purpose: their live email is already a placeholder.
const emailTaken = async (db, email, excludeUserId) => {
  const [tenant, user, admin] = await Promise.all([
    db.tenant.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    }),
    db.user.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true },
    }),
    db.superAdmin.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    }),
  ]);
  return Boolean(tenant || user || admin);
};

// Locks the tenant row, then re-reads it. Everything that changes seat usage runs after this.
const lockAndLoadTenant = async (tx, tenantId) => {
  await lockTenant(tx, tenantId);
  const tenant = await tx.tenant.findUnique({
    where: { id: tenantId },
    select: { onboardingStatus: true, accountStatus: true, deletedAt: true },
  });
  if (!tenant || tenant.deletedAt) {
    throw fail(404, ACCESS_CODES.NOT_FOUND, "Account not found");
  }
  if (tenant.accountStatus !== ACCOUNT.ACTIVE) {
    throw fail(
      403,
      ACCESS_CODES.ACCOUNT_BLOCKED,
      "This account is not active.",
    );
  }
  return tenant;
};

const loadAgent = async (tx, userId, tenantId) => {
  const user = await tx.user.findFirst({
    where: { id: userId, tenantId, deletedAt: null },
    select: AGENT_SELECT,
  });
  if (!user) throw userNotFound();
  return user;
};

// Must be called while the tenant row is locked.
// checkLimitAccess fails closed when the tenant has no operational plan.
const assertSeatAvailable = async (tenantId) => {
  const check = await checkLimitAccess(tenantId, "maxAgents");
  if (!check?.allowed) {
    throw fail(
      check?.status ?? 403,
      check?.code ?? "LIMIT_REACHED",
      check?.message ?? "Your plan's team seat limit has been reached.",
    );
  }
};

const conflict = (field, message) =>
  fail(409, "CONFLICT", message, [{ field, message }]);

// -----------------------------------------------------------
// CREATE
// -----------------------------------------------------------
export const createUserService = async (data, tenantId, actor, meta) => {
  if (!tenantId) {
    throw fail(401, ACCESS_CODES.INVALID_CREDENTIALS, "Tenant ID is required");
  }

  const name = String(data?.name ?? "").trim();
  const email = String(data?.email ?? "")
    .trim()
    .toLowerCase();
  const username = String(data?.username ?? "")
    .trim()
    .toLowerCase();
  const password = data?.password;

  if (name.length < 2 || !email || !password) {
    throw fail(
      422,
      ACCESS_CODES.INVALID_ARGUMENT,
      "Name, username, email and password are required",
    );
  }

  const formatError = validateUsernameFormat(username);
  if (formatError) {
    throw fail(422, ACCESS_CODES.INVALID_ARGUMENT, formatError, [
      { field: "username", message: formatError },
    ]);
  }

  const settings = await getAccessSettings({});
  const validityDays = Number(settings?.tempPasswordValidityDays) || 7;
  const now = new Date();
  const tempPasswordExpiresAt = new Date(now.getTime() + validityDays * DAY_MS);
  const hashedPassword = await hashPassword(password); // slow; keep it outside the transaction

  let created;
  try {
    created = await runInTx(async (tx) => {
      const tenant = await lockAndLoadTenant(tx, tenantId);

      if (tenant.onboardingStatus !== ONBOARDING.COMPLETED) {
        throw fail(
          409,
          "ONBOARDING_INCOMPLETE",
          "Finish setting up your account before adding team members.",
        );
      }

      if (await emailTaken(tx, email)) {
        throw conflict("email", "Email is already registered on the platform");
      }
      if (!(await isUsernameAvailable(username, { db: tx }))) {
        throw conflict("username", "This username is already taken");
      }

      await assertSeatAvailable(tenantId);

      return tx.user.create({
        data: {
          tenantId,
          name,
          username,
          email,
          password: hashedPassword,
          isActive: true,
          mustChangePassword: true,
          tempPasswordExpiresAt,
        },
        select: AGENT_SELECT,
      });
    });
  } catch (err) {
    if (err?.code === "P2002") {
      throw conflict("username", "Username or email is already in use");
    }
    throw err;
  }

  await audit(actor, meta, {
    action: "USER_CREATED",
    description: `Agent "${created.name}" (@${created.username}) created`,
    tenantId,
    targetId: created.id,
    targetName: created.name,
    metadata: {
      username: created.username,
      email: created.email,
      tempPasswordExpiresAt,
    },
  });

  return {
    message: "User created successfully",
    user: {
      id: created.id,
      name: created.name,
      username: created.username,
      email: created.email,
      tenantId: created.tenantId,
      isActive: created.isActive,
      mustChangePassword: created.mustChangePassword,
      tempPasswordExpiresAt: created.tempPasswordExpiresAt,
      type: "USER",
    },
  };
};

// -----------------------------------------------------------
// LIST
// -----------------------------------------------------------
export const getUsersByTenantService = async (tenantId) => {
  if (!tenantId) {
    throw fail(401, ACCESS_CODES.INVALID_CREDENTIALS, "Tenant ID is required");
  }

  const rows = await prisma.user.findMany({
    where: { tenantId, deletedAt: null },
    select: {
      ...AGENT_SELECT,
      _count: { select: { assignedContacts: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const now = new Date();
  const usersWithCount = rows.map(({ _count, ...user }) => ({
    ...shapeAgent(user, now),
    assignedContactCount: _count.assignedContacts,
  }));

  return {
    message: "Users fetched successfully",
    count: usersWithCount.length,
    activeCount: usersWithCount.filter((u) => u.isActive).length,
    users: usersWithCount,
  };
};

// -----------------------------------------------------------
// GET ONE
// -----------------------------------------------------------
export const getUserByIdService = async (userId, tenantId) => {
  requireIds(userId, tenantId);

  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId, deletedAt: null },
    select: AGENT_SELECT,
  });
  if (!user) throw userNotFound();

  return { message: "User fetched successfully", user: shapeAgent(user) };
};

// -----------------------------------------------------------
// UPDATE (name, email, isActive). Username is frozen; password is not changed here.
// -----------------------------------------------------------
export const updateUserByIdService = async (
  userId,
  tenantId,
  data,
  actor,
  meta,
) => {
  requireIds(userId, tenantId);

  if (data?.password !== undefined) {
    throw fail(
      422,
      ACCESS_CODES.INVALID_ARGUMENT,
      "Agents set their own password. Ask the agent to use 'Forgot password'.",
      [{ field: "password", message: "Cannot be set here" }],
    );
  }

  const provided = ["name", "username", "email", "isActive"].some(
    (key) => data?.[key] !== undefined,
  );
  if (!provided) {
    throw fail(422, ACCESS_CODES.INVALID_ARGUMENT, "No valid fields to update");
  }

  let outcome;
  try {
    outcome = await runInTx(async (tx) => {
      await lockAndLoadTenant(tx, tenantId);
      const existing = await loadAgent(tx, userId, tenantId);

      const updateData = {};
      const changedFields = [];

      if (data.username !== undefined) {
        const requested = String(data.username).trim().toLowerCase();
        if (requested !== existing.username) {
          throw fail(
            422,
            ACCESS_CODES.INVALID_ARGUMENT,
            "Username cannot be changed.",
            [{ field: "username", message: "Username cannot be changed" }],
          );
        }
      }

      if (data.name !== undefined) {
        const name = String(data.name).trim();
        if (name !== existing.name) {
          updateData.name = name;
          changedFields.push("name");
        }
      }

      if (data.email !== undefined) {
        const email = String(data.email).trim().toLowerCase();
        if (email !== String(existing.email).toLowerCase()) {
          if (await emailTaken(tx, email, userId)) {
            throw conflict("email", "Email already in use");
          }
          updateData.email = email;
          changedFields.push("email");
        }
      }

      let activation = null; // "ACTIVATED" | "DEACTIVATED"
      if (
        typeof data.isActive === "boolean" &&
        data.isActive !== existing.isActive
      ) {
        if (data.isActive) await assertSeatAvailable(tenantId);
        updateData.isActive = data.isActive;
        activation = data.isActive ? "ACTIVATED" : "DEACTIVATED";
      }

      if (Object.keys(updateData).length === 0) {
        return {
          user: existing,
          changed: false,
          changedFields,
          activation,
          revoked: null,
        };
      }

      const user = await tx.user.update({
        where: { id: userId },
        data: updateData,
        select: AGENT_SELECT,
      });

      let revoked = null;
      if (activation === "DEACTIVATED") {
        revoked = await revokeSessions(
          tx,
          SCOPE.agent(userId),
          REVOKE_REASON.USER_DEACTIVATED,
        );
      }

      return { user, changed: true, changedFields, activation, revoked };
    });
  } catch (err) {
    if (err?.code === "P2002") throw conflict("email", "Email already in use");
    throw err;
  }

  if (outcome.revoked) await outcome.revoked.purge();

  if (outcome.changedFields.length > 0) {
    await audit(actor, meta, {
      action: "USER_UPDATED",
      description: `Agent "${outcome.user.name}" updated (${outcome.changedFields.join(", ")})`,
      tenantId,
      targetId: userId,
      targetName: outcome.user.name,
      metadata: { fields: outcome.changedFields },
    });
  }
  if (outcome.activation) {
    await audit(actor, meta, {
      action:
        outcome.activation === "ACTIVATED"
          ? "USER_REACTIVATED"
          : "USER_DEACTIVATED",
      description: `Agent "${outcome.user.name}" ${
        outcome.activation === "ACTIVATED" ? "reactivated" : "deactivated"
      }`,
      tenantId,
      targetId: userId,
      targetName: outcome.user.name,
    });
  }

  return {
    message: outcome.changed
      ? "User updated successfully"
      : "No changes to save",
    user: shapeAgent(outcome.user),
  };
};

// -----------------------------------------------------------
// DEACTIVATE (never needs a seat check; ends the agent's session)
// -----------------------------------------------------------
export const deactivateUserByIdService = async (
  userId,
  tenantId,
  actor,
  meta,
) => {
  requireIds(userId, tenantId);

  const { updated: user, revoked } = await runInTx(async (tx) => {
    await lockAndLoadTenant(tx, tenantId);
    const existing = await loadAgent(tx, userId, tenantId);
    if (!existing.isActive) {
      throw fail(409, "ALREADY_INACTIVE", "User is already deactivated");
    }

    const updated = await tx.user.update({
      where: { id: userId },
      data: { isActive: false },
      select: AGENT_SELECT,
    });
    const revoked = await revokeSessions(
      tx,
      SCOPE.agent(userId),
      REVOKE_REASON.USER_DEACTIVATED,
    );
    return { updated, revoked };
  });
  await revoked.purge();

  await audit(actor, meta, {
    action: "USER_DEACTIVATED",
    description: `Agent "${user.name}" deactivated`,
    tenantId,
    targetId: userId,
    targetName: user.name,
  });

  return {
    message: "User deactivated successfully",
    user: shapeAgent(user),
  };
};

// -----------------------------------------------------------
// REACTIVATE (seat check under the tenant lock)
// -----------------------------------------------------------
export const reactivateUserByIdService = async (
  userId,
  tenantId,
  actor,
  meta,
) => {
  requireIds(userId, tenantId);

  const user = await runInTx(async (tx) => {
    await lockAndLoadTenant(tx, tenantId);
    const existing = await loadAgent(tx, userId, tenantId);
    if (existing.isActive) {
      throw fail(409, "ALREADY_ACTIVE", "User is already active");
    }

    await assertSeatAvailable(tenantId);

    return tx.user.update({
      where: { id: userId },
      data: { isActive: true },
      select: AGENT_SELECT,
    });
  });

  await audit(actor, meta, {
    action: "USER_REACTIVATED",
    description: `Agent "${user.name}" reactivated`,
    tenantId,
    targetId: userId,
    targetName: user.name,
  });

  return {
    message: "User reactivated successfully",
    user: shapeAgent(user),
  };
};

// -----------------------------------------------------------
// DELETE (soft delete / tombstone)
// The real username and email move into deletedUsername / deletedEmail and become
// reusable. The live columns are NOT NULL + UNIQUE, so they get unique placeholders.
// -----------------------------------------------------------
export const deleteUserByIdService = async (userId, tenantId, actor, meta) => {
  requireIds(userId, tenantId);

  const now = new Date();

  const { existing: removed, revoked } = await runInTx(async (tx) => {
    await lockAndLoadTenant(tx, tenantId);
    const existing = await loadAgent(tx, userId, tenantId);

    // Work items go back to the pool; history keeps pointing at the agent row.
    await tx.userTagMapping.deleteMany({ where: { userId } });
    await tx.ticket.updateMany({ where: { userId }, data: { userId: null } });
    await tx.ticketMessage.updateMany({
      where: { userId },
      data: { userId: null },
    });
    await tx.contact.updateMany({
      where: { tenantId, assignedTo: userId },
      data: { assignedTo: null, assignedAt: null },
    });
    await tx.conversation.updateMany({
      where: { tenantId, assignedTo: userId },
      data: { assignedTo: null },
    });
    const revoked = await revokeSessions(
      tx,
      SCOPE.agent(userId),
      REVOKE_REASON.ACCOUNT_DELETED,
      { now },
    );

    await tx.user.update({
      where: { id: userId },
      data: {
        deletedAt: now,
        deletedUsername: existing.username,
        deletedEmail: existing.email,
        username: `deleted_${userId}`,
        email: `deleted+${userId}@deleted.invalid`,
        isActive: false,
        mustChangePassword: false,
        tempPasswordExpiresAt: null,
        resetToken: null,
        resetTokenExpiry: null,
        pushToken: null,
        pushTokenUpdatedAt: null,
      },
    });

    return { existing, revoked };
  });
  await revoked.purge();

  await audit(actor, meta, {
    action: "USER_DELETED",
    description: `Agent "${removed.name}" (@${removed.username}) deleted`,
    tenantId,
    targetId: userId,
    targetName: removed.name,
    metadata: {
      username: removed.username,
      email: removed.email,
      wasActive: removed.isActive,
    },
  });

  return { message: "User deleted successfully" };
};

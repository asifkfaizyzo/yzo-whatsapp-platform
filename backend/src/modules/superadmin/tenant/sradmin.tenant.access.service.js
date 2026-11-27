// backend/src/modules/superadmin/tenant/sradmin.tenant.access.service.js (do not remove this comment)
import { AuditAction } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import logger from "../../../config/logger.js";
import { checkLimitAccess } from "../../../lib/entitlements/access.js";
import {
  AuthError,
  ACCESS_CODES,
  ACCOUNT,
  auditEvent,
  runInTx,
  lockTenant,
  cascadeAccountBlock,
  unblockAccount,
} from "../../../lib/access/index.js";
import { kickCancelWorker } from "../../../lib/razorpayCancel.service.js";
import { sendAccountBlockedEmail } from "../../email/index.js";
import { getTenantByIdService } from "./sradmin.tenant.service.js";

const notFound = (what = "Tenant") =>
  AuthError.fromCode(ACCESS_CODES.NOT_FOUND, `${what} not found`);

const conflict = (code, message) => new AuthError(message, 409, code);

const TENANT_FOR_ACCESS = {
  id: true,
  tenantName: true,
  email: true,
  accountStatus: true,
  deletedAt: true,
};

const AGENT_SELECT = {
  id: true,
  tenantId: true,
  name: true,
  username: true,
  email: true,
  isActive: true,
};

function audit({ actor, action, module, description, tenantId, targetId, targetType, targetName, meta, metadata }) {
  return auditEvent({
    actor,
    action,
    module,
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

// Until B7 (session service) every revoke is a plain delete of refresh-token rows.
// Owner tokens carry tenantId; agent tokens may carry only userId, so match both.
async function endAllSessions(tx, tenantId) {
  const agents = await tx.user.findMany({
    where: { tenantId },
    select: { id: true },
  });
  const agentIds = agents.map((a) => a.id);
  const res = await tx.refreshToken.deleteMany({
    where: {
      OR: [
        { tenantId },
        ...(agentIds.length ? [{ userId: { in: agentIds } }] : []),
      ],
    },
  });
  return res.count;
}

// ---------------------------------------------------------------------------
// Account block / unblock
// ---------------------------------------------------------------------------

export async function blockTenantService(tenantId, { reason }, actor, meta = {}) {
  const now = new Date();

  const { tenant, cascade, sessionsEnded } = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_FOR_ACCESS,
    });
    if (!t) throw notFound();
    if (t.accountStatus === ACCOUNT.DELETED || t.deletedAt) {
      throw new AuthError(
        "A deleted account cannot be blocked.",
        409,
        ACCESS_CODES.ILLEGAL_TRANSITION,
      );
    }
    if (t.accountStatus === ACCOUNT.BLOCKED) {
      throw conflict("ALREADY_BLOCKED", "This account is already blocked.");
    }

    // State + queue the Razorpay cancels (the subscription itself is left untouched).
    const c = await cascadeAccountBlock(
      tx,
      tenantId,
      { reason, actorId: actor.id },
      now,
    );
    const ended = await endAllSessions(tx, tenantId);
    return { tenant: t, cascade: c, sessionsEnded: ended };
  });

  // After commit: start the cancel worker (never blocks, never throws).
  if (cascade.postCommit?.kickCancelWorker) kickCancelWorker();

  await audit({
    actor,
    action: AuditAction.TENANT_BLOCKED,
    module: "TENANT",
    description: `Blocked account "${tenant.tenantName}"`,
    tenantId,
    targetId: tenantId,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {
      reason: cascade.account.reason,
      mandatesQueuedForCancel: cascade.cancels.length,
      sessionsEnded,
    },
  });

  if (tenant.email) {
    try {
      await sendAccountBlockedEmail(tenant.email, {
        tenantName: tenant.tenantName,
        reason: cascade.account.reason,
      });
    } catch (err) {
      logger.warn("Account blocked email failed", { tenantId, error: err?.message });
    }
  }

  return {
    tenant: await getTenantByIdService(tenantId),
    mandatesQueuedForCancel: cascade.cancels.length,
    sessionsEnded,
  };
}

export async function unblockTenantService(tenantId, actor, meta = {}) {
  const now = new Date();

  const tenant = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_FOR_ACCESS,
    });
    if (!t) throw notFound();
    if (t.accountStatus === ACCOUNT.DELETED || t.deletedAt) {
      throw new AuthError(
        "A deleted account cannot be unblocked.",
        409,
        ACCESS_CODES.ILLEGAL_TRANSITION,
      );
    }
    if (t.accountStatus !== ACCOUNT.BLOCKED) {
      throw conflict("NOT_BLOCKED", "This account is not blocked.");
    }
    // Only the account comes back. The subscription was never touched, and mandates
    // that were cancelled at Razorpay stay cancelled (the tenant sets up AutoPay again).
    await unblockAccount(tx, tenantId, { actorId: actor.id }, now);
    return t;
  });

  await audit({
    actor,
    action: AuditAction.TENANT_UNBLOCKED,
    module: "TENANT",
    description: `Unblocked account "${tenant.tenantName}"`,
    tenantId,
    targetId: tenantId,
    targetType: "Tenant",
    targetName: tenant.tenantName,
    meta,
    metadata: {},
  });

  return { tenant: await getTenantByIdService(tenantId) };
}

// ---------------------------------------------------------------------------
// Agent activate / deactivate (admin side)
// ---------------------------------------------------------------------------

async function assertSeatAvailable(tenantId) {
  const res = await checkLimitAccess(tenantId, "maxAgents");
  if (!res?.allowed) {
    throw new AuthError(
      res?.message || "The agent limit for this plan has been reached.",
      res?.status || 403,
      res?.code || "LIMIT_REACHED",
    );
  }
}

async function changeAgentActivity(agentId, makeActive, actor, meta) {
  // Find the owning tenant first so the tenant row can be locked before the agent is changed.
  const found = await prisma.user.findFirst({
    where: { id: agentId, deletedAt: null },
    select: { tenantId: true },
  });
  if (!found) throw notFound("Agent");

  const { tenant, agent, sessionsEnded } = await runInTx(async (tx) => {
    await lockTenant(tx, found.tenantId);

    const t = await tx.tenant.findUnique({
      where: { id: found.tenantId },
      select: TENANT_FOR_ACCESS,
    });
    if (!t || t.deletedAt || t.accountStatus === ACCOUNT.DELETED) {
      throw notFound("Tenant");
    }

    const current = await tx.user.findFirst({
      where: { id: agentId, tenantId: t.id, deletedAt: null },
      select: AGENT_SELECT,
    });
    if (!current) throw notFound("Agent");

    if (makeActive) {
      if (current.isActive) {
        throw conflict("ALREADY_ACTIVE", "This agent is already active.");
      }
      if (t.accountStatus !== ACCOUNT.ACTIVE) {
        throw AuthError.fromCode(
          ACCESS_CODES.ACCOUNT_BLOCKED,
          "Unblock the account before reactivating its agents.",
        );
      }
      await assertSeatAvailable(t.id);
      const updated = await tx.user.update({
        where: { id: agentId },
        data: { isActive: true },
        select: AGENT_SELECT,
      });
      return { tenant: t, agent: updated, sessionsEnded: 0 };
    }

    if (!current.isActive) {
      throw conflict("ALREADY_INACTIVE", "This agent is already inactive.");
    }
    const updated = await tx.user.update({
      where: { id: agentId },
      data: { isActive: false },
      select: AGENT_SELECT,
    });
    const ended = await tx.refreshToken.deleteMany({ where: { userId: agentId } });
    return { tenant: t, agent: updated, sessionsEnded: ended.count };
  });

  await audit({
    actor,
    action: makeActive ? AuditAction.USER_REACTIVATED : AuditAction.USER_DEACTIVATED,
    module: "USER",
    description: `${makeActive ? "Reactivated" : "Deactivated"} agent "${agent.name}" of "${tenant.tenantName}" (by admin)`,
    tenantId: tenant.id,
    targetId: agent.id,
    targetType: "User",
    targetName: agent.name,
    meta,
    metadata: { by: "ADMIN", username: agent.username, sessionsEnded },
  });

  const activeAgents = await prisma.user.count({
    where: { tenantId: tenant.id, deletedAt: null, isActive: true },
  });

  return { agent, activeAgents, sessionsEnded };
}

export const deactivateAgentService = (agentId, actor, meta = {}) =>
  changeAgentActivity(agentId, false, actor, meta);

export const reactivateAgentService = (agentId, actor, meta = {}) =>
  changeAgentActivity(agentId, true, actor, meta);
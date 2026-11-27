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
import {
  revokeSessions,
  listLiveSessions,
  SCOPE,
  REVOKE_REASON,
} from "../../../services/session.service.js";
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


// ---------------------------------------------------------------------------
// Account block / unblock
// ---------------------------------------------------------------------------


export async function blockTenantService(tenantId, { reason }, actor, meta = {}) {
  const now = new Date();


  const { tenant, cascade, revoked } = await runInTx(async (tx) => {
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


    // Block is the one action that ends EVERY session under the tenant
    // (owner + all agents), in the same transaction as the state change.
    const r =
      c.postCommit?.revokeSessionsForTenant !== false
        ? await revokeSessions(
            tx,
            SCOPE.tenant(tenantId),
            REVOKE_REASON.ACCOUNT_BLOCKED,
            { now },
          )
        : null;


    return { tenant: t, cascade: c, revoked: r };
  });


  // After commit: kill cached sessions / sockets, then start the cancel worker.
  const sessionsEnded = revoked?.count ?? 0;
  if (revoked) await revoked.purge();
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
// Force logout (one person at a time) and live-session list
// ---------------------------------------------------------------------------


// No agentId  -> ends the OWNER's session only.
// With agentId -> ends that ONE agent's session; the agent must belong to the tenant.
// There is deliberately no "everyone" option: block is the only action that does that.
export async function forceLogoutService(
  tenantId,
  { agentId = null, reason = null } = {},
  actor,
  meta = {},
) {
  const now = new Date();


  const { tenant, target, revoked } = await runInTx(async (tx) => {
    await lockTenant(tx, tenantId);
    const t = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: TENANT_FOR_ACCESS,
    });
    if (!t || t.deletedAt || t.accountStatus === ACCOUNT.DELETED) {
      throw notFound();
    }


    if (agentId) {
      const a = await tx.user.findFirst({
        where: { id: agentId, tenantId, deletedAt: null },
        select: AGENT_SELECT,
      });
      if (!a) throw notFound("Agent");
      const r = await revokeSessions(
        tx,
        SCOPE.agent(agentId),
        REVOKE_REASON.FORCE_LOGOUT,
        { now },
      );
      return {
        tenant: t,
        target: { kind: "AGENT", id: a.id, name: a.name },
        revoked: r,
      };
    }


    const r = await revokeSessions(
      tx,
      SCOPE.owner(tenantId),
      REVOKE_REASON.FORCE_LOGOUT,
      { now },
    );
    return {
      tenant: t,
      target: { kind: "OWNER", id: t.id, name: t.tenantName || t.email },
      revoked: r,
    };
  });


  await revoked.purge();


  await audit({
    actor,
    action: AuditAction.FORCE_LOGOUT,
    module: "SECURITY",
    description: `Forced sign-out of ${target.kind === "OWNER" ? "owner" : "agent"} "${target.name}" of "${tenant.tenantName}"`,
    tenantId,
    targetId: target.id,
    targetType: target.kind === "OWNER" ? "Tenant" : "User",
    targetName: target.name,
    meta,
    metadata: {
      target: target.kind,
      reason: reason || null,
      sessionsEnded: revoked.count,
    },
  });


  return { target, sessionsEnded: revoked.count };
}


export async function listTenantSessionsService(tenantId) {
  const t = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      id: true,
      tenantName: true,
      email: true,
      firstName: true,
      lastName: true,
      accountStatus: true,
      deletedAt: true,
    },
  });
  if (!t || t.deletedAt || t.accountStatus === ACCOUNT.DELETED) {
    throw notFound();
  }


  const result = await listLiveSessions(SCOPE.tenant(tenantId), { db: prisma });
  const rows = Array.isArray(result) ? result : result?.sessions ?? [];


  const ownerName =
    [t.firstName, t.lastName].filter(Boolean).join(" ") ||
    t.tenantName ||
    t.email;


  const sessions = rows
    .map((r) => {
      const isAgent = Boolean(r.userId);
      return {
        sessionId: r.id,
        kind: isAgent ? "AGENT" : "OWNER",
        personId: isAgent ? r.userId : t.id,
        agentId: isAgent ? r.userId : null,
        name: isAgent ? r.user?.name ?? null : ownerName,
        email: isAgent ? r.user?.email ?? null : t.email,
        platform: r.platform,
        userAgent: r.userAgent ?? null,
        ipAddress: r.ipAddress ?? null,
        lastUsedAt: r.lastUsedAt,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
      };
    })
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "OWNER" ? -1 : 1;
      return new Date(b.lastUsedAt) - new Date(a.lastUsedAt);
    });


  return { tenantId, total: sessions.length, sessions };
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
  const now = new Date();


  // Find the owning tenant first so the tenant row can be locked before the agent is changed.
  const found = await prisma.user.findFirst({
    where: { id: agentId, deletedAt: null },
    select: { tenantId: true },
  });
  if (!found) throw notFound("Agent");


  const { tenant, agent, revoked } = await runInTx(async (tx) => {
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
      return { tenant: t, agent: updated, revoked: null };
    }


    if (!current.isActive) {
      throw conflict("ALREADY_INACTIVE", "This agent is already inactive.");
    }
    const updated = await tx.user.update({
      where: { id: agentId },
      data: { isActive: false },
      select: AGENT_SELECT,
    });
    const r = await revokeSessions(
      tx,
      SCOPE.agent(agentId),
      REVOKE_REASON.USER_DEACTIVATED,
      { now },
    );
    return { tenant: t, agent: updated, revoked: r };
  });


  const sessionsEnded = revoked?.count ?? 0;
  if (revoked) await revoked.purge();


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
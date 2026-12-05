// backend/src/services/session.service.js (do not remove this comment)
import { randomUUID } from "node:crypto";
import prisma from "../config/prisma.js";
import redisConnection from "../config/redis.js";
import logger from "../config/logger.js";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  verifyRefreshTokenIgnoreExpiry,
} from "../modules/auth/jwt.service.js";

/**
 * Single source of truth for login sessions.
 *
 *  - One live session per tenant owner and per agent (a new login replaces the
 *    old one). SuperAdmin may hold several.
 *  - A session is one RefreshToken row. Its id travels as `sid` in BOTH the
 *    access and the refresh JWT.
 *  - Postgres is authoritative. Redis is only a cache and is never trusted when
 *    it is down or slow: every cache call is guarded and falls back to the DB.
 */

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // matches the refresh JWT (7d)
const ROTATION_GRACE_TTL_MS = 15 * 1000; // 15-second grace window for concurrent/StrictMode refreshes

export const REVOKE_REASON = Object.freeze({
  LOGOUT: "LOGOUT",
  REPLACED: "REPLACED",
  FORCE_LOGOUT: "FORCE_LOGOUT",
  ACCOUNT_BLOCKED: "ACCOUNT_BLOCKED",
  ACCOUNT_DELETED: "ACCOUNT_DELETED",
  USER_DEACTIVATED: "USER_DEACTIVATED",
  PASSWORD_CHANGED: "PASSWORD_CHANGED",
  EXPIRED: "EXPIRED",
});

const REASONS = new Set(Object.values(REVOKE_REASON));
const ACTOR_TYPES = new Set(["TENANT", "USER", "SUPERADMIN"]);

// -- scopes: who a revoke applies to --------------------------------------
export const SCOPE = Object.freeze({
  owner: (tenantId) => ({ kind: "OWNER", id: tenantId }),
  agent: (userId) => ({ kind: "AGENT", id: userId }),
  admin: (superAdminId) => ({ kind: "ADMIN", id: superAdminId }),
  tenant: (tenantId) => ({ kind: "TENANT", id: tenantId }),
});

const scopeWhere = (scope) => {
  if (!scope?.id) throw new Error("Session scope requires an id");
  switch (scope.kind) {
    case "OWNER":
      return { tenantId: scope.id };
    case "AGENT":
      return { userId: scope.id };
    case "ADMIN":
      return { superAdminId: scope.id };
    case "TENANT":
      return {
        OR: [{ tenantId: scope.id }, { user: { tenantId: scope.id } }],
      };
    default:
      throw new Error(`Unknown session scope: ${scope.kind}`);
  }
};

const singleScope = (actorType, actorId) =>
  actorType === "TENANT" ? SCOPE.owner(actorId) : SCOPE.agent(actorId);

const ownerColumns = (actorType, actorId) => {
  if (actorType === "TENANT") return { tenantId: actorId };
  if (actorType === "USER") return { userId: actorId };
  return { superAdminId: actorId };
};

const ownerMatches = (row, type, id) =>
  type === "TENANT"
    ? row.tenantId === id
    : type === "USER"
      ? row.userId === id
      : row.superAdminId === id;

const assertReason = (reason) => {
  if (!REASONS.has(reason)) throw new Error(`Invalid session revoke reason: ${reason}`);
};

const trunc = (v, n) => (v ? String(v).slice(0, n) : null);

export const platformFrom = (value) =>
  String(value ?? "").trim().toUpperCase() === "MOBILE" ? "MOBILE" : "WEB";

const stripJwtMeta = (claims) => {
  const { iat, exp, nbf, jti, sid, ...rest } = claims || {};
  return rest;
};

// -- In-memory Grace Map (works whether Redis is connected or offline) ------
const rotGraceMap = new Map();

const rememberRotation = (sid, oldToken, newToken) => {
  const key = `${sid}:${oldToken}`;
  rotGraceMap.set(key, { newToken, expiresAt: Date.now() + ROTATION_GRACE_TTL_MS });
  setTimeout(() => rotGraceMap.delete(key), ROTATION_GRACE_TTL_MS + 2000);
};

const checkRotationGrace = async (sid, oldToken) => {
  const mem = rotGraceMap.get(`${sid}:${oldToken}`);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.newToken;
  }

  if (redisReady()) {
    try {
      return await withTimeout(redisConnection.get(`rot:${sid}:${oldToken}`));
    } catch {
      return null;
    }
  }

  return null;
};

// -- Redis cache (guarded) --------------------------------------------------
const LIVE = "1";
const LIVE_TTL_S = 30;
const TOMBSTONE_TTL_S = 20 * 60;
const REDIS_TIMEOUT_MS = 150;
const LAST_USED_THROTTLE_MS = 60 * 1000;
const keyOf = (sid) => `sess:${sid}`;

const redisReady = () => redisConnection?.status === "ready";

const withTimeout = (promise) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("redis timeout")), REDIS_TIMEOUT_MS);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });

const cacheGet = async (sid) => {
  if (!redisReady()) return null;
  try {
    return await withTimeout(redisConnection.get(keyOf(sid)));
  } catch {
    return null;
  }
};

const cacheMarkLive = async (sid) => {
  if (!redisReady()) return;
  try {
    await withTimeout(redisConnection.set(keyOf(sid), LIVE, "EX", LIVE_TTL_S, "NX"));
  } catch {
    /* cache only */
  }
};

const cacheTombstone = async (sids, reason) => {
  if (!sids?.length || !redisReady()) return;
  try {
    const pipe = redisConnection.pipeline();
    for (const sid of sids) pipe.set(keyOf(sid), reason, "EX", TOMBSTONE_TTL_S);
    await withTimeout(pipe.exec());
  } catch (err) {
    logger.warn("Session tombstone write failed (DB is still authoritative)", {
      error: err?.message,
    });
  }
};

// -- revoke listeners -------------------------------------------------------
const listeners = new Set();

export const onSessionsRevoked = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const purgeSessions = async (sessionIds, reason) => {
  if (!sessionIds?.length) return;
  await cacheTombstone(sessionIds, reason);
  for (const fn of listeners) {
    try {
      await fn({ sessionIds, reason });
    } catch (err) {
      logger.warn("Session revoke listener failed", { error: err?.message });
    }
  }
};

export const revokeSessions = async (
  db,
  scope,
  reason,
  { exceptSessionId = null, now = new Date() } = {},
) => {
  assertReason(reason);
  const where = scopeWhere(scope);
  const except = exceptSessionId ? { id: { not: exceptSessionId } } : {};

  const { count } = await db.refreshToken.updateMany({
    where: { ...where, ...except, isRevoked: false },
    data: { isRevoked: true, revokedAt: now, revokedReason: reason },
  });

  const rows = count
    ? await db.refreshToken.findMany({
        where: {
          ...where,
          ...except,
          isRevoked: true,
          revokedAt: now,
          revokedReason: reason,
        },
        select: { id: true },
      })
    : [];
  const sessionIds = rows.map((r) => r.id);

  return { count, sessionIds, purge: () => purgeSessions(sessionIds, reason) };
};

export const endSessions = async (scope, reason, opts = {}) => {
  const r = await revokeSessions(prisma, scope, reason, opts);
  await r.purge();
  return { count: r.count, sessionIds: r.sessionIds };
};

export const issueSession = async ({
  accessClaims,
  refreshClaims = null,
  platform = null,
  userAgent = null,
  ipAddress = null,
  now = new Date(),
}) => {
  const actorId = accessClaims?.id;
  const actorType = accessClaims?.type;
  if (!actorId || !ACTOR_TYPES.has(actorType)) {
    throw new Error("issueSession requires accessClaims with an id and a valid type");
  }

  const sessionId = randomUUID();
  const refreshToken = signRefresh(
    sessionId,
    refreshClaims || { id: actorId, type: actorType },
  );
  const accessToken = generateAccessToken({
    ...stripJwtMeta(accessClaims),
    sid: sessionId,
  });
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const lockKey = `session:${actorType}:${actorId}`;

  const replaced = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;

      const stamp = new Date();
      const result =
        actorType === "SUPERADMIN"
          ? null
          : await revokeSessions(
              tx,
              singleScope(actorType, actorId),
              REVOKE_REASON.REPLACED,
              { now: stamp },
            );

      await tx.refreshToken.create({
        data: {
          id: sessionId,
          token: refreshToken,
          ...ownerColumns(actorType, actorId),
          expiresAt,
          platform: platformFrom(platform),
          userAgent: trunc(userAgent, 500),
          ipAddress: trunc(ipAddress, 64),
          lastUsedAt: now,
          isRevoked: false,
        },
      });
      return result;
    },
    { maxWait: 5000, timeout: 10000 },
  );

  if (replaced?.count) await replaced.purge();

  return {
    sessionId,
    accessToken,
    refreshToken,
    expiresAt,
    replacedCount: replaced?.count ?? 0,
  };
};

const signRefresh = (sessionId, claims) =>
  generateRefreshToken({ ...stripJwtMeta(claims), sid: sessionId, jti: randomUUID() });

export const mintRefreshToken = (sessionId, claims) => signRefresh(sessionId, claims);

export const mintAccessToken = (sessionId, claims) =>
  generateAccessToken({ ...stripJwtMeta(claims), sid: sessionId });

export const resolveRefresh = async (refreshToken, actorType, now = new Date()) => {
  let claims;
  try {
    claims = verifyRefreshToken(refreshToken);
  } catch {
    return { ok: false, reason: "INVALID" };
  }
  if (!claims?.sid || claims.type !== actorType || !claims.id) {
    return { ok: false, reason: "INVALID" };
  }

  const row = await prisma.refreshToken.findUnique({ where: { id: claims.sid } });
  if (!row) return { ok: false, reason: "NOT_FOUND" };
  if (!ownerMatches(row, actorType, claims.id)) return { ok: false, reason: "INVALID" };
  if (row.isRevoked) {
    return { ok: false, reason: row.revokedReason || "INVALID", session: row };
  }
  if (row.expiresAt <= now) return { ok: false, reason: "EXPIRED", session: row };

  // If already rotated, check if this token is within the grace period window
  if (row.token !== refreshToken) {
    const activeToken = await checkRotationGrace(claims.sid, refreshToken);
    if (activeToken && activeToken === row.token) {
      return { ok: true, session: row, claims, isGracePeriod: true };
    }
    return { ok: false, reason: "INVALID", session: row };
  }

  return { ok: true, session: row, claims, isGracePeriod: false };
};

export const rotateRefreshToken = async ({
  sessionId,
  oldToken,
  newToken,
  now = new Date(),
  db = prisma,
}) => {
  const { count } = await db.refreshToken.updateMany({
    where: { id: sessionId, token: oldToken, isRevoked: false, expiresAt: { gt: now } },
    data: {
      token: newToken,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      lastUsedAt: now,
    },
  });

  if (count === 1) {
    rememberRotation(sessionId, oldToken, newToken);
    if (redisReady()) {
      try {
        await withTimeout(
          redisConnection.set(`rot:${sessionId}:${oldToken}`, newToken, "EX", 15)
        );
      } catch {
        /* non-critical cache write */
      }
    }
  }

  return count === 1;
};

export const checkSession = async (sessionId, now = new Date()) => {
  if (!sessionId) return { live: false, reason: "NO_SESSION" };

  const cached = await cacheGet(sessionId);
  if (cached === LIVE) return { live: true };
  if (cached) return { live: false, reason: cached };

  const row = await prisma.refreshToken.findUnique({
    where: { id: sessionId },
    select: { isRevoked: true, revokedReason: true, expiresAt: true, lastUsedAt: true },
  });
  if (!row) return { live: false, reason: "NOT_FOUND" };

  if (row.isRevoked) {
    const reason = row.revokedReason || "REVOKED";
    await cacheTombstone([sessionId], reason);
    return { live: false, reason };
  }
  if (row.expiresAt <= now) return { live: false, reason: "EXPIRED" };

  await cacheMarkLive(sessionId);

  if (now.getTime() - row.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    prisma.refreshToken
      .updateMany({
        where: {
          id: sessionId,
          lastUsedAt: { lt: new Date(now.getTime() - LAST_USED_THROTTLE_MS) },
        },
        data: { lastUsedAt: now },
      })
      .catch(() => {});
  }
  return { live: true };
};

export const logoutSession = async ({ refreshToken = null, sessionId = null } = {}) => {
  try {
    let sid = sessionId || null;
    if (!sid && refreshToken) {
      try {
        sid = verifyRefreshTokenIgnoreExpiry(refreshToken)?.sid || null;
      } catch {
        return { ended: false, session: null };
      }
    }
    if (!sid && !refreshToken) return { ended: false, session: null };

    const row = await prisma.refreshToken.findFirst({
      where: sid ? { id: sid } : { token: refreshToken },
      select: { id: true, tenantId: true, userId: true, superAdminId: true },
    });
    if (!row) return { ended: false, session: null };

    const { count } = await prisma.refreshToken.updateMany({
      where: { id: row.id, isRevoked: false },
      data: {
        isRevoked: true,
        revokedAt: new Date(),
        revokedReason: REVOKE_REASON.LOGOUT,
      },
    });
    if (count) await purgeSessions([row.id], REVOKE_REASON.LOGOUT);

    return { ended: count === 1, session: row };
  } catch (err) {
    logger.warn("Logout session cleanup failed", { error: err?.message });
    return { ended: false, session: null };
  }
};

export const findDeadSessions = async (sessionIds, now = new Date()) => {
  if (!sessionIds?.length) return [];
  const rows = await prisma.refreshToken.findMany({
    where: { id: { in: sessionIds } },
    select: { id: true, isRevoked: true, revokedReason: true, expiresAt: true },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return sessionIds.flatMap((id) => {
    const r = byId.get(id);
    if (!r) return [{ id, reason: "NOT_FOUND" }];
    if (r.isRevoked) return [{ id, reason: r.revokedReason || "REVOKED" }];
    if (r.expiresAt <= now) return [{ id, reason: "EXPIRED" }];
    return [];
  });
};

export const listLiveSessions = async (scope, { db = prisma, now = new Date() } = {}) =>
  db.refreshToken.findMany({
    where: { ...scopeWhere(scope), isRevoked: false, expiresAt: { gt: now } },
    orderBy: { lastUsedAt: "desc" },
    select: {
      id: true,
      platform: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
      tenantId: true,
      userId: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });

export const deleteDeadSessions = async ({ retentionDays = 30, now = new Date() } = {}) => {
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  const { count } = await prisma.refreshToken.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
  });
  return count;
};
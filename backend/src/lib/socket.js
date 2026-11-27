// backend/src/lib/socket.js (do not remove this comment)

import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";
import { registerCallSocketHandlers } from "../modules/whatsapp/call.socket.js";
import {
  checkSession,
  findDeadSessions,
  onSessionsRevoked,
} from "../services/session.service.js";

let io = null;
let stopListening = null;
let sweepTimer = null;
let sweeping = false;

// -- Session -> socket plumbing --
const sessionRoom = (sid) => `session:${sid}`;

// Why a session ended -> the code the client sees. Anything else is a plain
// "session ended, log in again".
const END_CODE = {
  REPLACED: "SESSION_REPLACED",
  ACCOUNT_BLOCKED: "ACCOUNT_BLOCKED",
  USER_DEACTIVATED: "USER_DEACTIVATED",
};
const endCodeFor = (reason) => END_CODE[reason] || "SESSION_ENDED";

// Tell every socket of these sessions why, then drop them.
const endSocketsOfSessions = (sessionIds, reason) => {
  if (!io || !sessionIds?.length) return;
  const code = endCodeFor(reason);
  for (const sid of sessionIds) {
    const room = sessionRoom(sid);
    io.to(room).emit("session_ended", { code, reason });
    io.in(room).disconnectSockets(true);
  }
};

// Safety net for kills that happened on another server instance, or while
// Redis was down: re-check every live socket's session in ONE query.
const sweepSessions = async () => {
  if (!io || sweeping) return;
  sweeping = true;
  try {
    const sids = new Set();
    for (const s of io.sockets.sockets.values()) {
      if (s.sessionId) sids.add(s.sessionId);
    }
    if (!sids.size) return;

    const dead = await findDeadSessions([...sids]);
    for (const { id, reason } of dead) {
      endSocketsOfSessions([id], reason);
    }
  } catch (err) {
    logger.error(`[socket] session sweep failed: ${err.message}`);
  } finally {
    sweeping = false;
  }
};

// -- Online User Tracking (in-memory) --
const onlineUsers = new Map();

const addOnlineUser = (tenantId, userId) => {
  if (!tenantId || !userId) return;
  if (!onlineUsers.has(tenantId)) {
    onlineUsers.set(tenantId, new Set());
  }
  onlineUsers.get(tenantId).add(userId);
  console.log(`User online: ${userId} (tenant ${tenantId})`);
};

const removeOnlineUser = (tenantId, userId) => {
  if (!tenantId || !userId) return;
  const set = onlineUsers.get(tenantId);
  if (set) {
    set.delete(userId);
    if (set.size === 0) onlineUsers.delete(tenantId);
  }
  console.log(`User offline: ${userId} (tenant ${tenantId})`);
};

export const isUserOnline = (tenantId, userId) => {
  return onlineUsers.get(tenantId)?.has(userId) || false;
};

export const getOnlineUsers = (tenantId) => {
  return Array.from(onlineUsers.get(tenantId) || []);
};

// -- Conversation Presence & Live Typing --
const conversationViewers = new Map();
const conversationTyping = new Map();

const conversationIdFrom = (data) => {
  const id = typeof data === "object" ? data?.conversationId : data;
  return typeof id === "string" && id.length > 0 && id.length <= 64 ? id : null;
};

// Owners may open any conversation in their tenant. Agents only the ones
// assigned to them. Anyone else (SuperAdmin included) may not.
const canJoinConversation = async (socket, conversationId) => {
  if (!socket.tenantId) return false;

  let where;
  if (socket.userType === "TENANT") {
    where = { id: conversationId, tenantId: socket.tenantId };
  } else if (socket.userType === "USER") {
    where = {
      id: conversationId,
      tenantId: socket.tenantId,
      assignedTo: socket.userId,
    };
  } else {
    return false;
  }

  const row = await prisma.conversation.findFirst({
    where,
    select: { id: true },
  });
  return !!row;
};

// -----------------------------------------------------------
// SOCKET INITIALIZATION
// -----------------------------------------------------------
export const initSocket = (server) => {
  io = new Server(server, {
    cors: {
      origin: process.env.FRONTEND_URLS
        ? process.env.FRONTEND_URLS.split(",")
        : "*",
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  // Kill sockets the moment their session is revoked on this instance.
  if (stopListening) stopListening();
  stopListening = onSessionsRevoked(({ sessionIds, reason }) =>
    endSocketsOfSessions(sessionIds, reason),
  );

  // ...and re-check everything periodically as a safety net.
  if (sweepTimer) clearInterval(sweepTimer);
  const sweepMs = Number(process.env.SOCKET_SWEEP_MS) || 60_000;
  sweepTimer = setInterval(sweepSessions, sweepMs);
  sweepTimer.unref?.();

  // 1. Handshake Authentication (token + live session)
  io.use(async (socket, next) => {
    // The message carries the code so a client can branch on err.message.
    const reject = (code) => {
      const e = new Error(code);
      e.data = { code };
      return next(e);
    };

    let decoded;
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.split(" ")[1];

      if (!token) {
        return next(
          new Error("Authentication token required for WebSocket connection"),
        );
      }

      decoded = jwt.verify(token, process.env.ACCESS_SECRET);
    } catch (err) {
      console.warn(`Socket auth rejected: ${err.message}`);
      return next(new Error("Unauthorized socket connection"));
    }

    if (!decoded?.id || !decoded?.type) {
      return next(new Error("Unauthorized socket connection"));
    }

    // A token without a session id predates sessions: log in again.
    if (!decoded.sid) return reject("SESSION_ENDED");

    let verdict;
    try {
      verdict = await checkSession(decoded.sid);
    } catch (err) {
      // Fail closed. The client may retry; this is not a logout.
      logger.error(`[socket] session check failed: ${err.message}`);
      return reject("SESSION_CHECK_FAILED");
    }

    if (!verdict.live) return reject(endCodeFor(verdict.reason));

    socket.user = decoded;
    socket.sessionId = decoded.sid;
    socket.tenantId = decoded.type === "TENANT" ? decoded.id : decoded.tenantId;
    socket.userId = decoded.id;
    socket.userType = decoded.type;

    next();
  });

  // 2. Connection Handler
  io.on("connection", async (socket) => {
    console.log(
      `Socket connected: ${socket.id} (${socket.userType} - ${socket.userId})`,
    );

    // One room per session so a kill reaches exactly this login.
    socket.join(sessionRoom(socket.sessionId));

    // Track online agents
    if (socket.userType === "USER" && socket.tenantId && socket.userId) {
      addOnlineUser(socket.tenantId, socket.userId);

      setTimeout(async () => {
        try {
          const { processQueuedConversations } =
            await import("../modules/contacts/contact.queue.service.js");
          await processQueuedConversations(socket.tenantId);
        } catch (err) {
          console.error("Failed to process queue on user connect:", err);
        }
      }, 2000);
    }

    // Automatically join tenant room from verified token
    if (socket.tenantId) {
      socket.join(socket.tenantId);
      console.log(
        `Socket ${socket.id} automatically joined tenant room: ${socket.tenantId}`,
      );
    }

    // Room joining
    socket.on("join_tenant", (tenantId) => {
      const targetId = tenantId || socket.tenantId;
      if (
        targetId &&
        (socket.tenantId === targetId || socket.userType === "SUPERADMIN")
      ) {
        socket.join(targetId);
        console.log(`Socket ${socket.id} joined tenant room: ${targetId}`);
      }
    });

    socket.on("join_superadmin", () => {
      if (socket.userType === "SUPERADMIN") {
        socket.join("superadmin_room");
        console.log(`Socket ${socket.id} joined superadmin room`);
      }
    });

    // Yourself, or (as an owner) an agent in your own tenant.
    socket.on("join_user", async (userId) => {
      try {
        if (typeof userId !== "string" || !userId) return;

        let allowed = socket.userId === userId;
        if (!allowed && socket.userType === "TENANT" && socket.tenantId) {
          const agent = await prisma.user.findFirst({
            where: { id: userId, tenantId: socket.tenantId, deletedAt: null },
            select: { id: true },
          });
          allowed = !!agent;
        }

        if (allowed && socket.connected) {
          socket.join(`user_${userId}`);
          console.log(`User ${userId} joined room`);
        }
      } catch (err) {
        logger.error(`[socket] join_user failed: ${err.message}`);
      }
    });

    // -- Conversation Presence & Live Typing --
    const getUserInfo = () => ({
      userId: socket.userId,
      name:
        socket.user?.name ||
        socket.user?.email?.split("@")[0] ||
        (socket.userType === "TENANT" ? "Admin" : "Agent"),
      email: socket.user?.email || "",
      type: socket.userType,
    });

    const broadcastViewers = (conversationId) => {
      const socketMap = conversationViewers.get(conversationId);
      const viewersList = [];
      const seenUsers = new Set();
      if (socketMap) {
        for (const info of socketMap.values()) {
          if (!seenUsers.has(info.userId)) {
            seenUsers.add(info.userId);
            viewersList.push(info);
          }
        }
      }
      io.to(`conversation_${conversationId}`).emit(
        "conversation_viewers_updated",
        {
          conversationId,
          viewers: viewersList,
        },
      );
    };

    const broadcastTyping = (conversationId) => {
      const userMap = conversationTyping.get(conversationId);
      const typingList = [];
      if (userMap) {
        for (const [uId, entry] of userMap.entries()) {
          typingList.push({ userId: uId, name: entry.name });
        }
      }
      io.to(`conversation_${conversationId}`).emit("agent_typing_updated", {
        conversationId,
        typingAgents: typingList,
      });
    };

    socket.on("join_conversation", async (data) => {
      try {
        const conversationId = conversationIdFrom(data);
        if (!conversationId) return;

        if (!(await canJoinConversation(socket, conversationId))) return;
        if (!socket.connected) return;

        socket.join(`conversation_${conversationId}`);
        socket.activeConversationId = conversationId;

        if (!conversationViewers.has(conversationId)) {
          conversationViewers.set(conversationId, new Map());
        }
        conversationViewers.get(conversationId).set(socket.id, getUserInfo());
        broadcastViewers(conversationId);
      } catch (err) {
        logger.error(`[socket] join_conversation failed: ${err.message}`);
      }
    });

    socket.on("leave_conversation", (data) => {
      const conversationId = conversationIdFrom(data);
      if (!conversationId) return;

      socket.leave(`conversation_${conversationId}`);

      if (conversationViewers.has(conversationId)) {
        conversationViewers.get(conversationId).delete(socket.id);
        if (conversationViewers.get(conversationId).size === 0) {
          conversationViewers.delete(conversationId);
        }
      }

      if (
        conversationTyping.has(conversationId) &&
        conversationTyping.get(conversationId).has(socket.userId)
      ) {
        const entry = conversationTyping.get(conversationId).get(socket.userId);
        if (entry?.timerId) clearTimeout(entry.timerId);
        conversationTyping.get(conversationId).delete(socket.userId);
        if (conversationTyping.get(conversationId).size === 0) {
          conversationTyping.delete(conversationId);
        }
        broadcastTyping(conversationId);
      }

      socket.activeConversationId = null;
      broadcastViewers(conversationId);
    });

    socket.on("agent_typing_start", (data) => {
      const conversationId = conversationIdFrom(data);
      if (!conversationId) return;
      // Only someone who was allowed into the conversation may type in it.
      if (!socket.rooms.has(`conversation_${conversationId}`)) return;

      const userInfo = getUserInfo();

      if (!conversationTyping.has(conversationId)) {
        conversationTyping.set(conversationId, new Map());
      }

      const userMap = conversationTyping.get(conversationId);
      const existingEntry = userMap.get(socket.userId);
      if (existingEntry?.timerId) clearTimeout(existingEntry.timerId);

      const timerId = setTimeout(() => {
        if (conversationTyping.has(conversationId)) {
          conversationTyping.get(conversationId).delete(socket.userId);
          if (conversationTyping.get(conversationId).size === 0) {
            conversationTyping.delete(conversationId);
          }
          broadcastTyping(conversationId);
        }
      }, 4000);

      userMap.set(socket.userId, { name: userInfo.name, timerId });
      broadcastTyping(conversationId);
    });

    socket.on("agent_typing_stop", (data) => {
      const conversationId = conversationIdFrom(data);
      if (!conversationId) return;

      if (conversationTyping.has(conversationId)) {
        const userMap = conversationTyping.get(conversationId);
        const existingEntry = userMap.get(socket.userId);
        if (existingEntry?.timerId) clearTimeout(existingEntry.timerId);
        userMap.delete(socket.userId);
        if (userMap.size === 0) {
          conversationTyping.delete(conversationId);
        }
        broadcastTyping(conversationId);
      }
    });

    // -- WhatsApp WebRTC Calling --
    registerCallSocketHandlers(socket, io);

    // -- Disconnect --
    socket.on("disconnect", () => {
      if (socket.userType === "USER" && socket.tenantId && socket.userId) {
        removeOnlineUser(socket.tenantId, socket.userId);
      }

      for (const [convId, socketMap] of conversationViewers.entries()) {
        if (socketMap.has(socket.id)) {
          socketMap.delete(socket.id);
          if (socketMap.size === 0) {
            conversationViewers.delete(convId);
          }
          broadcastViewers(convId);
        }
      }

      if (socket.userId) {
        for (const [convId, userMap] of conversationTyping.entries()) {
          if (userMap.has(socket.userId)) {
            const entry = userMap.get(socket.userId);
            if (entry?.timerId) clearTimeout(entry.timerId);
            userMap.delete(socket.userId);
            if (userMap.size === 0) {
              conversationTyping.delete(convId);
            }
            broadcastTyping(convId);
          }
        }
      }
    });
  });

  return io;
};

// -----------------------------------------------------------
// EMIT FUNCTIONS
// -----------------------------------------------------------
export const getIO = () => io;

export const emitToUser = (userId, event, data) => {
  if (!io) return;
  io.to(`user_${userId}`).emit(event, data);
  console.log(`USER EVENT: ${event} -> user_${userId}`);
};

export const emitToTenant = (tenantId, event, data) => {
  if (!io) return;
  io.to(tenantId).emit(event, data);
  console.log(`TENANT EVENT: ${event} -> ${tenantId}`);
};

export const emitToSuperAdmin = (event, data) => {
  if (!io) return;
  io.to("superadmin_room").emit(event, data);
  console.log(`SUPERADMIN EVENT: ${event}`);
};

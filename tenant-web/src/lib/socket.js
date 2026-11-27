// tenant-web/src/lib/socket.js (do not remove this comment)
import { io } from "socket.io-client";
import { useAuthStore } from "../store/useAuthStore";


const socketUrl = import.meta.env.VITE_BACKEND_URL;


// Codes that mean "this session is over". Never reconnect on these.
const ENDED_CODES = new Set([
  "SESSION_REPLACED",
  "ACCOUNT_BLOCKED",
  "USER_DEACTIVATED",
  "SESSION_ENDED",
]);

const MAX_CHECK_RETRIES = 5;


// ═══════════════════════════════════════════════════════════
// Helper: Get auth token from Zustand store (in-memory)
// ═══════════════════════════════════════════════════════════
const getAuthToken = () => {
  const token = useAuthStore.getState().accessToken;
  return token;
};


// ═══════════════════════════════════════════════════════════
// Helper: react to the server ending (or being unable to check) the session.
// Returns a function that cancels any pending retry.
// ═══════════════════════════════════════════════════════════
const watchSession = (sock, onEnded) => {
  let retryTimer = null;
  let retries = 0;
  let stopped = false;

  sock.on("connect", () => {
    retries = 0;
  });

  sock.on("connect_error", (err) => {
    const code = err?.data?.code || err?.message;

    if (ENDED_CODES.has(code)) {
      onEnded(code);
      return;
    }

    // Could not verify the session right now. Not a logout: try again shortly.
    if (code === "SESSION_CHECK_FAILED" && !retryTimer && retries < MAX_CHECK_RETRIES) {
      retries += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!stopped && !sock.connected) sock.connect();
      }, 5000);
    }
  });

  // The server kicked this session (replaced, blocked, password changed...).
  sock.on("session_ended", (payload) => {
    onEnded(payload?.code || "SESSION_ENDED");
  });

  return () => {
    stopped = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };
};


// ── For Inbox (manual connect) ──
export const socket = io(socketUrl, {
  auth: (cb) => {
    cb({ token: getAuthToken() });
  },
  withCredentials: true,
  transports: ["websocket"],
  autoConnect: false,
});

watchSession(socket, (code) => {
  console.warn("🚫 Session ended:", code);
  socket.disconnect();
});


// ── For TopNavBar (stable persistent connection) ──
let _persistentSocket = null;
let _currentToken = null;
let _stopWatching = null;

// The access token whose session the server said is over. We do not open a
// new socket with it; a fresh login gives a new token.
let _endedToken = null;


// lib/socket.js


export const getSocket = () => {
  // ✅ Guard: no token = no socket
  const token = useAuthStore.getState().accessToken;
  if (!token) {
    console.log("⏳ getSocket() called with no token — returning null");
    return null;
  }

  // The server already told us this session is over.
  if (token === _endedToken) {
    return null;
  }


  if (!_persistentSocket) {
    _persistentSocket = io(socketUrl, {
      auth: (cb) => {
        cb({ token: useAuthStore.getState().accessToken });
      },
      withCredentials: true,
      transports: ["websocket"],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    _currentToken = token;


    _persistentSocket.on("connect", () => {
      console.log("✅ Persistent socket connected:", _persistentSocket.id);
    });


    _persistentSocket.on("connect_error", (err) => {
      console.error("❌ Socket error:", err?.data?.code || err.message);
    });


    _persistentSocket.on("disconnect", (reason) => {
      console.log("🔌 Socket disconnected:", reason);
    });


    _stopWatching = watchSession(_persistentSocket, (code) => {
      console.warn("🚫 Session ended:", code);
      _endedToken = _currentToken;
      disconnectSocket();
    });
  }


  return _persistentSocket;
};


export const disconnectSocket = () => {
  if (_stopWatching) {
    _stopWatching();
    _stopWatching = null;
  }
  if (_persistentSocket) {
    _persistentSocket.disconnect();
    _persistentSocket = null;
    _currentToken = null;
  }
};
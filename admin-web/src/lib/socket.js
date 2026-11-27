// admin-web/src/lib/socket.js (do not remove this comment)
//Admin-Web Notification System
import { io } from "socket.io-client";
import { useAdminAuthStore } from "../store/useAdminAuthStore";


const socketUrl = import.meta.env.VITE_API_URL;


let _adminSocket = null;
let _currentToken = null;

// The access token whose session the server said is over. We do not open a
// new socket with it; a fresh login or refresh gives a new token and clears this.
let _endedToken = null;

let _retryTimer = null;
let _retryCount = 0;
const MAX_CHECK_RETRIES = 5;

// Codes that mean "this session is over". Never reconnect on these.
const ENDED_CODES = new Set([
  "SESSION_REPLACED",
  "ACCOUNT_BLOCKED",
  "USER_DEACTIVATED",
  "SESSION_ENDED",
]);


export const getAdminSocket = () => {
  const token = useAdminAuthStore.getState().accessToken;


  if (!token) {
    console.log("⏳ getAdminSocket() — no token, returning null");
    return null;
  }


  // The server already told us this session is over.
  if (token === _endedToken) {
    return null;
  }


  // If token changes, reset socket connection
  if (_adminSocket && _currentToken !== token) {
    console.log("🔄 Admin token changed — resetting admin socket");
    disconnectAdminSocket();
  }


  if (!_adminSocket) {
    console.log("🔌 Creating new persistent admin socket...");


    _adminSocket = io(socketUrl, {
      auth: (cb) => {
        cb({ token: useAdminAuthStore.getState().accessToken });
      },
      withCredentials: true,
      transports: ["websocket"],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });


    _currentToken = token;


    _adminSocket.on("connect", () => {
      _retryCount = 0;
      console.log("✅ Admin socket connected:", _adminSocket.id);
    });


    _adminSocket.on("connect_error", (err) => {
      const code = err?.data?.code || err?.message;
      console.error("❌ Admin socket error:", code);


      if (ENDED_CODES.has(code)) {
        stopForEndedSession(code);
        return;
      }


      // Could not verify the session right now. Not a logout: try again shortly.
      if (code === "SESSION_CHECK_FAILED") {
        scheduleCheckRetry();
      }
    });


    // The server kicked this session (replaced, blocked, password changed...).
    _adminSocket.on("session_ended", (payload) => {
      stopForEndedSession(payload?.code || "SESSION_ENDED");
    });


    _adminSocket.on("disconnect", (reason) => {
      console.log("🔌 Admin socket disconnected:", reason);
    });
  }


  return _adminSocket;
};


const stopForEndedSession = (code) => {
  const endedToken = _currentToken;
  console.warn("🚫 Admin session ended:", code);
  disconnectAdminSocket();
  _endedToken = endedToken;
};


const scheduleCheckRetry = () => {
  if (_retryTimer || _retryCount >= MAX_CHECK_RETRIES) return;
  _retryCount += 1;
  _retryTimer = setTimeout(() => {
    _retryTimer = null;
    if (_adminSocket && !_adminSocket.connected) _adminSocket.connect();
  }, 5000);
};


export const disconnectAdminSocket = () => {
  if (_retryTimer) {
    clearTimeout(_retryTimer);
    _retryTimer = null;
  }
  _retryCount = 0;


  if (_adminSocket) {
    console.log("🔌 Disconnecting admin socket...");
    _adminSocket.removeAllListeners();
    _adminSocket.disconnect();
    _adminSocket = null;
    _currentToken = null;
  }
};
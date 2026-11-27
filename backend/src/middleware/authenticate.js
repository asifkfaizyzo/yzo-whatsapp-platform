// backend/src/middleware/authenticate.js (do not remove this comment)


/**
 * Unified JWT authentication middleware.
 *
 * Decodes the Bearer token, checks that the session it belongs to is still
 * live, and attaches actor identity to the request.
 * Does NOT load the full entity from the database. That's the job of
 * the role guard middleware (requireTenant, requireUser, requireSRAdmin).
 *
 * The only per-request lookup here is the session check, which is served
 * from a short Redis cache and falls back to the database.
 *
 * Sets on req:
 *   req.actorId    - database ID
 *   req.actorType  - "TENANT" | "USER" | "SUPERADMIN"
 *   req.actorEmail - email from token payload
 *   req.sessionId  - session id from the token (always set; a token without
 *                    one is rejected)
 */


import jwt from "jsonwebtoken";
import { error } from "../utils/response.js";
import logger from "../config/logger.js";
import { checkSession } from "../services/session.service.js";
import { ACCESS_CODES } from "../lib/access/access.constants.js";


// Why a session is dead -> what the client is told. Anything not listed here
// is a plain "log in again".
const DEAD_SESSION = {
  REPLACED: {
    code: ACCESS_CODES.SESSION_REPLACED,
    message:
      "You were signed out because this account was signed in on another device.",
  },
  ACCOUNT_BLOCKED: {
    code: ACCESS_CODES.ACCOUNT_BLOCKED,
    message: "This account has been blocked.",
  },
  USER_DEACTIVATED: {
    code: ACCESS_CODES.USER_DEACTIVATED,
    message: "This user account has been deactivated.",
  },
};


const DEAD_SESSION_DEFAULT = {
  code: ACCESS_CODES.INVALID_CREDENTIALS,
  message: "Your session has ended. Please log in again.",
};


export const authenticate = async (req, res, next) => {
  const header = req.headers.authorization;


  if (!header || !header.startsWith("Bearer ")) {
    return error(res, "Access token required", 401);
  }


  const token = header.split(" ")[1];


  if (!token) {
    return error(res, "Access token required", 401);
  }


  let decoded;
  try {
    decoded = jwt.verify(token, process.env.ACCESS_SECRET);
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return error(res, "Access token expired", 401);
    }
    if (err.name === "JsonWebTokenError") {
      return error(res, "Invalid access token", 401);
    }
    return error(res, "Authentication failed", 401);
  }


  if (!decoded.id || !decoded.type) {
    return error(res, "Invalid token payload", 401);
  }


  // -- Session check --
  // Every token must carry a session id, and it is only good while that
  // session is live. A token without one predates sessions: log in again.
  if (!decoded.sid) {
    return error(res, DEAD_SESSION_DEFAULT.message, 401, DEAD_SESSION_DEFAULT.code);
  }


  let verdict;
  try {
    verdict = await checkSession(decoded.sid);
  } catch (err) {
    // Fail closed: never let a request through on an unverified session.
    logger.error(`[authenticate] session check failed: ${err.message}`);
    return error(
      res,
      "Could not verify your session. Please try again.",
      503,
      "SESSION_CHECK_FAILED",
    );
  }


  if (!verdict.live) {
    const why = DEAD_SESSION[verdict.reason] || DEAD_SESSION_DEFAULT;
    return error(res, why.message, 401, why.code);
  }


  req.actorId = decoded.id;
  req.actorType = decoded.type;
  req.actorEmail = decoded.email || null;
  req.sessionId = decoded.sid;


  next();
};
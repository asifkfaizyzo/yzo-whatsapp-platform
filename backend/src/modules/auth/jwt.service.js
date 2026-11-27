// backend/src/modules/auth/jwt.service.js (do not remove this comment)
import jwt from "jsonwebtoken";


//generate access token
const generateAccessToken = (payload) => {
  return jwt.sign(payload, process.env.ACCESS_SECRET, { expiresIn: "15m" });
};


//generate refresh token
const generateRefreshToken = (payload) => {
  return jwt.sign(payload, process.env.REFRESH_SECRET, { expiresIn: "7d" });
};


//verify access token
const verifyAccessToken = (token) => {
  return jwt.verify(token, process.env.ACCESS_SECRET);
};


//verify refresh token
const verifyRefreshToken = (token) => {
  return jwt.verify(token, process.env.REFRESH_SECRET);
};


// Signature is still checked, but an expired token is accepted. Used only by
// logout, so a session can be ended even after its refresh token has expired.
const verifyRefreshTokenIgnoreExpiry = (token) => {
  return jwt.verify(token, process.env.REFRESH_SECRET, {
    ignoreExpiration: true,
  });
};


export {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyRefreshTokenIgnoreExpiry,
};
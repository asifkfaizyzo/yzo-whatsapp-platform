// backend/src/lib/tempPassword.js (do not remove this comment)

import { randomInt } from "node:crypto";
import { decrypt } from "./crypto.js";

// Characters that are easy to read out of an email (no 0/O, 1/l/I).
// Specials are a subset of the allowed set (!@#$%^&*) and are HTML-safe.
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SPECIAL = "!@#$%*";
const ALL = UPPER + LOWER + DIGITS + SPECIAL;

const pick = (set) => set[randomInt(set.length)];

/**
 * Random temporary password that always satisfies passwordRule
 * (8+ chars, one uppercase, one number, one of !@#$%^&*).
 */
export const generateTempPassword = (length = 14) => {
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SPECIAL)];
  while (chars.length < length) chars.push(pick(ALL));

  // Fisher-Yates shuffle with a secure RNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

/**
 * Strict decrypt. lib/crypto.js decrypt() returns the ciphertext itself when
 * decryption fails; this wrapper turns that into a thrown error so a reveal
 * can never show garbage.
 */
export const decryptTempPasswordStrict = (stored) => {
  if (typeof stored !== "string" || stored.split(":").length !== 3) {
    throw new Error("Stored value is not an encrypted blob");
  }
  const plain = decrypt(stored);
  if (!plain || plain === stored) {
    throw new Error("Decryption failed");
  }
  return plain;
};
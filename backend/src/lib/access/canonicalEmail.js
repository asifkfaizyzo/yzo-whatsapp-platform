// backend/src/lib/access/canonicalEmail.js (do not remove this comment)

// Plain normalization (login lookups, storage).
export const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

// Canonical form used ONLY for the one-trial-per-person check.
// Returns null for anything that is not a plausible email.
export function canonicalEmail(email) {
  const e = normalizeEmail(email);
  const at = e.lastIndexOf("@");
  if (at < 1 || at === e.length - 1) return null;

  let local = e.slice(0, at);
  let domain = e.slice(at + 1);
  if (!domain.includes(".") || /\s/.test(e)) return null;

  if (domain === "googlemail.com") domain = "gmail.com";

  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus); // keep local if it starts with "+"

  if (domain === "gmail.com") local = local.replace(/\./g, "");
  if (!local) return null;

  return `${local}@${domain}`;
}
// backend/src/lib/access/settings.js (do not remove this comment)

import prisma from "../../config/prisma.js";

export const ACCESS_SETTING_DEFAULTS = Object.freeze({
  pendingTimeLimitHours: 24,
  staleOnboardingDays: 7,
  staleOnboardingWarnDays: 5,
  postUnblockRetentionDays: 7,
  tempPasswordValidityDays: 7,
  nonBillingAuditRetentionMonths: 12,
  defaultGraceDays: 7,
  trialRetentionDays: 7,
  paidRetentionDays: 90,
  defaultTrialDays: 14,
});

const TTL_MS = 15_000;
let cache = null; // { at, value }

export function invalidateAccessSettings() {
  cache = null;
}

// db: pass a transaction client to read inside a transaction (cache is bypassed).
export async function getAccessSettings({ fresh = false, db = null } = {}) {
  const useCache = !fresh && !db;
  if (useCache && cache && Date.now() - cache.at < TTL_MS) return cache.value;

  const row = await (db || prisma).platformSettings.findFirst();

  const value = { ...ACCESS_SETTING_DEFAULTS };
  if (row) {
    for (const key of Object.keys(ACCESS_SETTING_DEFAULTS)) {
      const v = row[key];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) value[key] = v;
    }
  }
  Object.freeze(value);

  if (!db) cache = { at: Date.now(), value };
  return value;
}
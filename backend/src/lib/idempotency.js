// backend/src/lib/idempotency.js (do not remove this comment)
import redisConnection from "../config/redis.js";

// Meta stops retrying after 24 hours, so we only need to remember for 24h
const DEDUP_TTL_SECONDS = 60 * 60 * 24;

const seenKey = (eventId) => `webhook:seen:${eventId}`;

/**
 * Atomically check if a webhook event was already processed.
 * Uses Redis SET NX (set if not exists) for atomicity.
 *
 * @param {string} eventId - Unique ID from Meta (message.id or status.id + status)
 * @returns {Promise<boolean>} true = NEW event, false = DUPLICATE
 */
export const isNewWebhookEvent = async (eventId) => {
  // Safety fallback: if no ID, process it (don't block)
  if (!eventId) {
    console.warn("[Idempotency] No eventId provided, processing anyway");
    return true;
  }

  try {
    // SET NX EX 86400 = "set only if not exists, expire in 24h"
    // Returns 'OK' if key was created, null if it already existed
    const result = await redisConnection.set(
      seenKey(eventId),
      Date.now().toString(),
      "EX",
      DEDUP_TTL_SECONDS,
      "NX",
    );

    return result === "OK";
  } catch (error) {
    console.error("[Idempotency] Redis error:", error.message);
    // If Redis fails, process the webhook anyway (fail open)
    return true;
  }
};

/**
 * Forget an event so Meta's retry (or the queue's retry) is processed instead of
 * being skipped as a duplicate. Called when a job fails after claiming the event.
 * Never throws: a failed release only means the retry is skipped, as before.
 */
export const releaseWebhookEvent = async (eventId) => {
  if (!eventId) return false;
  try {
    await redisConnection.del(seenKey(eventId));
    return true;
  } catch (error) {
    console.error("[Idempotency] Could not release event:", error.message);
    return false;
  }
};
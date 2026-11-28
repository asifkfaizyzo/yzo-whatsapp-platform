// backend/src/cron/jobs/razorpay-cancel-retry.job.js (do not remove this comment)
import cron from "node-cron";
import logger from "../../config/logger.js";
import { processDueCancelTasks } from "../../lib/razorpayCancel.service.js";

const BATCH = 50;
const MAX_PASSES = 5;

/**
 * Retries every Razorpay mandate cancel that is due (the first attempt may have been lost to a
 * restart or a Razorpay outage). Never throws. Returns the summed summary.
 */
export const runCancelRetry = async () => {
  const total = { found: 0, done: 0, retry: 0, gaveUp: 0, skipped: 0 };
  try {
    for (let pass = 0; pass < MAX_PASSES; pass += 1) {
      const s = await processDueCancelTasks({ limit: BATCH });
      for (const key of Object.keys(total)) total[key] += s[key] || 0;
      if (s.found < BATCH) break;
    }
    if (total.found > 0) {
      logger.info("Razorpay cancel retry run", total);
    }
  } catch (err) {
    logger.error("Razorpay cancel retry run failed", { error: err?.message });
  }
  return total;
};

export const startRazorpayCancelRetryJob = () => {
  let running = false;
  cron.schedule(
    "*/5 * * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await runCancelRetry();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log("[CancelRetry] Job scheduled, runs every 5 minutes (UTC)");
};
// backend/src/cron/jobs/reconcile.job.js (do not remove this comment)
import cron from "node-cron";
import { reconcilePendingMoney } from "../../lib/billing/reconcile.service.js";

export async function runReconcile() {
  try {
    return await reconcilePendingMoney();
  } catch (err) {
    console.error("[Reconcile] failed:", err.message);
    return null;
  }
}

let running = false;

export function startReconcileJob() {
  cron.schedule(
    "*/15 * * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await runReconcile();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log("[Reconcile] scheduled every 15 minutes (UTC)");
}
// backend/src/cron/jobs/session-cleanup.job.js (do not remove this comment)
import cron from "node-cron";
import { deleteDeadSessions } from "../../services/session.service.js";

const RETENTION_DAYS = 30;

export async function runSessionCleanup({ now = new Date() } = {}) {
  try {
    const r = await deleteDeadSessions({ retentionDays: RETENTION_DAYS, now });
    const deleted =
      typeof r === "number" ? r : (r?.count ?? r?.deleted ?? null);
    console.log(`[SessionCleanup] removed ${deleted ?? "?"} dead sessions`);
    return { deleted, failed: false };
  } catch (err) {
    console.error("[SessionCleanup] failed:", err.message);
    return { deleted: null, failed: true };
  }
}

let running = false;

export function startSessionCleanupJob() {
  cron.schedule(
    "50 3 * * *",
    async () => {
      if (running) return;
      running = true;
      try {
        await runSessionCleanup();
      } finally {
        running = false;
      }
    },
    { timezone: "UTC" },
  );
  console.log("[SessionCleanup] scheduled 03:50 UTC daily");
}
// backend/src/cron/workers/zoho-sync.worker.js (do not remove this comment)

import { Worker } from "bullmq";
import { QUEUE_NAME_ZOHO_SYNC } from "../queues/zoho-sync.queue.js";
import { redisConnection } from "../../config/redis.js";
import { dlqQueue } from "../queues/dlq.queue.js";
import { syncTenantContactsToZoho } from "../../modules/zoho/crm/zoho.contact.service.js";
import { getTenantMode } from "../../lib/access/tenantMode.js";

export const processZohoSyncJob = async (job) => {
  const { tenantId, syncType } = job.data;

  if (!tenantId) {
    throw new Error("Tenant ID is required in Zoho sync job payload");
  }

  console.log(
    `?? [ZohoSyncWorker] Processing Job ${job.id} for tenant ${tenantId} (${syncType || "FULL"})`,
  );

  // Drop 4: only fully operational tenants sync to Zoho
  if ((await getTenantMode(tenantId)) !== "FULL") {
    return { skipped: true, reason: "tenant_not_operational" };
  }

  return await syncTenantContactsToZoho(tenantId, { syncType });
};

export const startZohoSyncWorker = () => {
  const worker = new Worker(QUEUE_NAME_ZOHO_SYNC, processZohoSyncJob, {
    connection: redisConnection,
    concurrency: 3, // Safe concurrency respecting Zoho rate limits
  });

  worker.on("completed", (job) => {
    console.log(
      `? [ZohoSyncWorker] Job ${job.id} completed successfully for tenant ${job.data?.tenantId}`,
    );
  });

  worker.on("failed", async (job, err) => {
    console.error(`? [ZohoSyncWorker] Job ${job?.id} failed:`, err.message);

    if (job && job.attemptsMade >= job.opts.attempts) {
      try {
        await dlqQueue.add(
          "failed-zoho-sync",
          {
            originalJobId: job.id,
            originalJobName: job.name,
            originalData: job.data,
            failedAt: new Date().toISOString(),
            attempts: job.attemptsMade,
            errorMessage: err.message,
            errorStack: err.stack,
            originalQueue: QUEUE_NAME_ZOHO_SYNC,
          },
          { jobId: `dlq_zoho_${job.id}_${Date.now()}` },
        );

        console.warn(
          `?? [DLQ] Zoho sync job ${job.id} moved to DLQ after ${job.attemptsMade} attempts`,
        );
      } catch (dlqError) {
        console.error(
          "?? [DLQ] Failed to push Zoho job to DLQ:",
          dlqError.message,
        );
      }
    }
  });

  console.log("?? Zoho sync worker started (concurrency: 3) with DLQ support");
  return worker;
};

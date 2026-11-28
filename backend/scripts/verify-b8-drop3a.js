// backend/scripts/verify-b8-drop3a.js (do not remove this comment)
import prisma from "../src/config/prisma.js";
import { cleanupWebhookEvents } from "../src/cron/jobs/webhook-cleanup.job.js";
import {
  runCancelRetry,
  startRazorpayCancelRetryJob,
} from "../src/cron/jobs/razorpay-cancel-retry.job.js";

const RUN = Date.now().toString(36);
const PREFIX = `b8d3a-${RUN}`;
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(Date.now() - days * DAY);

let failures = 0;
const check = (name, ok, extra) => {
  if (ok) console.log(`PASS  ${name}${extra !== undefined ? `  (${extra})` : ""}`);
  else {
    failures += 1;
    console.log(`FAIL  ${name}${extra !== undefined ? `  (${extra})` : ""}`);
  }
};

// label, provider, createdAt age (days), processedAt age (days), should be deleted
const FIXTURES = [
  ["rzp100", "RAZORPAY", 100, 100, true],
  ["rzp30", "RAZORPAY", 30, 30, false],
  ["rzp1", "RAZORPAY", 1, 1, false],
  ["rzpMixed", "RAZORPAY", 100, 0, false],
  ["shop10", "SHOPIFY", 10, 10, true],
  ["shop3", "SHOPIFY", 3, 3, false],
  ["shopMixed", "SHOPIFY", 10, 0, false],
  ["woo8", "WOOCOMMERCE", 8, 8, true],
  ["woo6", "WOOCOMMERCE", 6, 6, false],
  ["other10", "VERIFY_OTHER", 10, 10, true],
];

const exists = async (label) =>
  (await prisma.webhookEvent.count({ where: { eventId: `${PREFIX}-${label}` } })) > 0;

const countOurs = () =>
  prisma.webhookEvent.count({ where: { eventId: { startsWith: PREFIX } } });

async function main() {
  console.log("--- Webhook cleanup ---");
  for (const [label, provider, created, processed] of FIXTURES) {
    await prisma.webhookEvent.create({
      data: {
        provider,
        eventId: `${PREFIX}-${label}`,
        eventType: "verify.test",
        createdAt: ago(created),
        processedAt: ago(processed),
      },
    });
  }

  // 2500 old rows to force several delete batches
  const bulk = Array.from({ length: 2500 }, (_, i) => ({
    provider: "SHOPIFY",
    eventId: `${PREFIX}-bulk-${i}`,
    eventType: "verify.bulk",
    createdAt: ago(20),
    processedAt: ago(20),
  }));
  await prisma.webhookEvent.createMany({ data: bulk });

  const run1 = await cleanupWebhookEvents(new Date());
  check("cleanup run 1 had no failures", run1.failed === 0, JSON.stringify(run1));
  check("cleanup deleted at least the old fixtures", run1.total >= 2500 + 4, `total=${run1.total}`);

  for (const [label, provider, created, processed, shouldDelete] of FIXTURES) {
    const there = await exists(label);
    check(
      `${provider} ${created}d/${processed}d ${shouldDelete ? "deleted" : "kept"}`,
      shouldDelete ? !there : there,
    );
  }

  const bulkLeft = await prisma.webhookEvent.count({
    where: { eventId: { startsWith: `${PREFIX}-bulk-` } },
  });
  check("all 2500 bulk rows deleted across batches", bulkLeft === 0, `left=${bulkLeft}`);

  const keptBefore = await countOurs();
  await cleanupWebhookEvents(new Date());
  const keptAfter = await countOurs();
  check("cleanup run 2 removes nothing more of ours", keptBefore === keptAfter, `${keptBefore} -> ${keptAfter}`);

  console.log("--- Razorpay cancel retry ---");
  check("start function is exported", typeof startRazorpayCancelRetryJob === "function");
  const retry = await runCancelRetry();
  check(
    "retry run returns a summary and does not throw",
    retry && typeof retry.found === "number",
    JSON.stringify(retry),
  );
  if (retry.found > 0) {
    console.log(`NOTE  ${retry.found} due cancel task(s) were processed against Razorpay (dev keys).`);
  }
}

try {
  await main();
} catch (err) {
  failures += 1;
  console.log("FAIL  script crashed:", err);
} finally {
  await prisma.webhookEvent
    .deleteMany({ where: { eventId: { startsWith: PREFIX } } })
    .catch(() => {});
  console.log(failures ? `${failures} FAILED` : "ALL PASSED");
  await prisma.$disconnect();
  process.exit(failures ? 1 : 0);
}
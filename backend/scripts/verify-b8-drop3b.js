// backend/scripts/verify-b8-drop3b.js (do not remove this comment)
import "dotenv/config";

const RUN = Date.now().toString(36);
let failed = 0;
const check = (name, ok, extra = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
};

const { default: prisma } = await import("../src/config/prisma.js");
const { redisConnection } = await import("../src/config/redis.js");
const { isNewWebhookEvent, releaseWebhookEvent } = await import("../src/lib/idempotency.js");
const worker = await import("../src/cron/workers/webhook.worker.js");
const { ACCOUNT, ONBOARDING, SUBSCRIPTION } = await import("../src/lib/access/index.js");
const messages = await import("../src/modules/messages/message.service.js");
const shared = await import("../src/modules/webhook/woocommerce/woocommerce.webhook.shared.js");
const { handleWooCommerceAuthEvent } = await import("../src/modules/webhook/woocommerce/woocommerce.auth.webhook.controller.js");
const { handleWooCommerceCartEvent } = await import("../src/modules/webhook/woocommerce/woocommerce.cart.webhook.controller.js");

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const daysFromNow = (n) => new Date(now + n * DAY);

// ---------- 1. Redis claim and release ----------
console.log("--- Dedupe claim and release ---");
for (let i = 0; i < 30 && redisConnection.status !== "ready"; i += 1) {
  await new Promise((r) => setTimeout(r, 100));
}
if (redisConnection.status !== "ready") {
  console.log("SKIP  Redis is not ready, skipping dedupe checks");
} else {
  const key = `verify-b8d3b-${RUN}`;
  check("first claim is new", (await isNewWebhookEvent(key)) === true);
  check("second claim is a duplicate", (await isNewWebhookEvent(key)) === false);
  await releaseWebhookEvent(key);
  check("claim works again after release", (await isNewWebhookEvent(key)) === true);
  await releaseWebhookEvent(key);

  // FAIL_TEST must no longer throw. Unknown phone id, so the job claims the key and returns.
  const msgId = `wamid.verify3b${RUN}`;
  const body = {
    object: "whatsapp_business_account",
    entry: [{
      id: `verify-waba-${RUN}`,
      changes: [{
        field: "messages",
        value: {
          metadata: { phone_number_id: `verify-phone-${RUN}` },
          messages: [{ id: msgId, from: "910000000000", type: "text", text: { body: "FAIL_TEST" } }],
        },
      }],
    }],
  };
  let threw = false;
  try { await worker.processWebhookJob({ data: body }); } catch { threw = true; }
  check("FAIL_TEST message no longer throws", !threw);
  check("job reached the message branch (key claimed)", (await redisConnection.exists(`webhook:seen:msg:${msgId}`)) === 1);
  await releaseWebhookEvent(`msg:${msgId}`);
}

// ---------- 2. Inbound mode ----------
console.log("--- Inbound mode (FULL / STORE_ONLY / drop) ---");
const base = { accountStatus: ACCOUNT.ACTIVE, onboardingStatus: ONBOARDING.COMPLETED, deletedAt: null };
const mode = (o) => worker.isTenantSubscriptionOperational({ ...base, ...o }, new Date(now));
const cases = [
  ["ACTIVE inside period", { subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(10) }, "FULL"],
  ["TRIALING inside period", { subscriptionStatus: SUBSCRIPTION.TRIALING, planPeriodEnd: daysFromNow(3) }, "FULL"],
  ["ACTIVE in grace", { subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(-1), graceEndsAt: daysFromNow(5) }, "FULL"],
  ["subscription BLOCKED inside paid period", { subscriptionStatus: SUBSCRIPTION.BLOCKED, planPeriodEnd: daysFromNow(5) }, "FULL"],
  ["ACTIVE past grace", { subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(-30), graceEndsAt: daysFromNow(-20) }, "STORE_ONLY"],
  ["TRIALING past end", { subscriptionStatus: SUBSCRIPTION.TRIALING, planPeriodEnd: daysFromNow(-2) }, "STORE_ONLY"],
  ["stored EXPIRED", { subscriptionStatus: SUBSCRIPTION.EXPIRED, planPeriodEnd: daysFromNow(-5) }, "STORE_ONLY"],
  ["account BLOCKED", { accountStatus: ACCOUNT.BLOCKED, subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(10) }, false],
  ["account DELETED", { accountStatus: ACCOUNT.DELETED, subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(10) }, false],
  ["deletedAt set", { deletedAt: new Date(), subscriptionStatus: SUBSCRIPTION.ACTIVE, planPeriodEnd: daysFromNow(10) }, false],
  ["subscription BLOCKED past paid period", { subscriptionStatus: SUBSCRIPTION.BLOCKED, planPeriodEnd: daysFromNow(-3) }, false],
  ["no plan (NONE)", { subscriptionStatus: SUBSCRIPTION.NONE }, false],
  ["onboarding not finished", { onboardingStatus: ONBOARDING.PENDING, subscriptionStatus: SUBSCRIPTION.NONE }, false],
];
for (const [label, o, want] of cases) {
  const got = mode(o);
  check(`${label} -> ${want}`, got === want, `got ${got}`);
}
check("null tenant -> false", worker.isTenantSubscriptionOperational(null) === false);

// ---------- 3. Send gate ----------
console.log("--- Send gate ---");
const fakeTenant = `verify-no-tenant-${RUN}`;
const gateCases = [
  ["sendMessageService", () => messages.sendMessageService({ contactId: "x", tenantId: fakeTenant, senderId: null, senderType: "SYSTEM", text: "hi" })],
  ["sendMediaMessageService", () => messages.sendMediaMessageService({ contactId: "x", conversationId: "y", tenantId: fakeTenant, senderId: null, senderType: "SYSTEM", file: { path: "verify-missing-file", mimetype: "image/png", originalname: "a.png", size: 1 } })],
  ["sendTemplateMessageService", () => messages.sendTemplateMessageService({ contactId: "x", tenantId: fakeTenant, senderId: null, senderType: "SYSTEM", templateId: "t" })],
];
for (const [name, run] of gateCases) {
  let code = null;
  try { await run(); } catch (e) { code = e.code; }
  check(`${name} refuses a tenant that is not operational`, code === "ACCOUNT_NOT_OPERATIONAL", `code ${code}`);
}

// ---------- 4. Woo responses ----------
console.log("--- WooCommerce rejection parity ---");
const mkRes = () => ({
  code: 200, body: null,
  status(c) { this.code = c; return this; },
  json(b) { this.body = b; return this; },
});
for (const [name, handler] of [["auth", handleWooCommerceAuthEvent], ["cart", handleWooCommerceCartEvent]]) {
  const noSig = mkRes();
  await handler({ query: { tenantId: `verify-no-tenant-${RUN}` }, headers: {}, rawBody: Buffer.from("{}"), body: {} }, noSig);
  const badSig = mkRes();
  await handler({
    query: { tenantId: `verify-no-tenant-${RUN}` },
    headers: { "x-sudoreply-timestamp": String(Math.floor(now / 1000)), "x-sudoreply-signature": "sha256=" + "a".repeat(64) },
    rawBody: Buffer.from("{}"), body: {},
  }, badSig);
  check(`${name}: unknown tenant is 401 with the shared message`,
    noSig.code === 401 && noSig.body?.message === shared.WOO_REJECTED_MESSAGE);
  check(`${name}: unknown tenant and bad signature give identical responses`,
    JSON.stringify(noSig.body) === JSON.stringify(badSig.body) && noSig.code === badSig.code);
  const missing = mkRes();
  await handler({ query: {}, headers: {}, rawBody: Buffer.from("{}"), body: {} }, missing);
  check(`${name}: missing tenantId stays 400`, missing.code === 400);
}

console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
try { await redisConnection.quit(); } catch {}
await prisma.$disconnect();
process.exit(failed === 0 ? 0 : 1);
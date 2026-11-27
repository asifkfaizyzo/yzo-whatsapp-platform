// backend/src/utils/tenantDeletion.js (do not remove this comment)
import fs from "fs/promises";
import path from "path";
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";

/**
 * Removes all physical media directories belonging to a tenant from disk.
 * Safe and non-throwing if directories do not exist.
 */
export const removeTenantMediaDirectories = async (tenantId) => {
  if (!tenantId) return;
  const dirs = [
    path.resolve("uploads", "tenants", tenantId),
    path.resolve("uploads", "calls", tenantId),
  ];

  for (const dir of dirs) {
    try {
      await fs.rm(dir, { recursive: true, force: true });
    } catch (err) {
      logger.warn(
        `[TenantDeletion] Warning removing directory ${dir}: ${err.message}`,
      );
    }
  }
};

// Call rows the webhook could not attribute to a number are stored under this value.
// They cannot be tied to a tenant, so they are never deleted by phone id.
const UNATTRIBUTABLE_PHONE_IDS = new Set(["unknown"]);

// Prisma puts the actual reason on the LAST lines of its error message.
const reasonOf = (err) =>
  String(err?.message || err)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(-3)
    .join(" | ");

/**
 * Erases all operational and transactional workspace data belonging to a single tenant.
 * Runs in isolated steps so a failure in one step does not stop the others.
 * Safe and idempotent: it can be re-run on an already-erased tenant.
 *
 * Returns { failedSteps }. An empty list means everything was erased. Callers must
 * NOT mark the tenant as erased (contentErasedAt) while failedSteps is not empty.
 *
 * `db` exists so tests can inject a failing client. Production calls omit it.
 */
export const eraseTenantWorkspaceData = async (
  tenantId,
  { db = prisma } = {},
) => {
  if (!tenantId) return { failedSteps: ["tenant_id_missing"] };

  const failedSteps = [];

  const runStep = async (stepName, fn) => {
    try {
      await fn();
      return true;
    } catch (err) {
      failedSteps.push(stepName);
      logger.error(
        `[TenantDeletion] Erase step "${stepName}" failed for tenant ${tenantId}`,
        { error: reasonOf(err), code: err?.code },
      );
      return false;
    }
  };

  // 1. Automation & FAQs
  await runStep("automation", async () => {
    await db.flowNode.deleteMany({ where: { flow: { tenantId } } });
    await db.keywordTrigger.deleteMany({ where: { tenantId } });
    await db.botFaq.deleteMany({ where: { tenantId } });
    await db.flow.deleteMany({ where: { tenantId } });
  });

  // 2. Broadcasts
  await runStep("broadcasts", async () => {
    await db.broadcastRecipient.deleteMany({
      where: { broadcast: { tenantId } },
    });
    await db.broadcastTag.deleteMany({ where: { broadcast: { tenantId } } });
    await db.broadcast.deleteMany({ where: { tenantId } });
  });

  // 3. Calling & Recordings
  // Call tables have no tenant column. The only link is the phone number id, which is
  // TenantWhatsApp.whatsappPhoneId. It is read here, BEFORE the TenantWhatsApp row is
  // removed, and the row is removed only if this step succeeds (so a retry can find it).
  const callingOk = await runStep("calling", async () => {
    const wa = await db.tenantWhatsApp.findUnique({
      where: { tenantId },
      select: { whatsappPhoneId: true },
    });
    const phoneId = String(wa?.whatsappPhoneId ?? "").trim();
    if (!phoneId || UNATTRIBUTABLE_PHONE_IDS.has(phoneId.toLowerCase())) return;

    // A number also held by another tenant's row is not ours to wipe.
    const heldByOthers = await db.tenantWhatsApp.count({
      where: { whatsappPhoneId: phoneId, tenantId: { not: tenantId } },
    });
    if (heldByOthers > 0) {
      logger.warn(
        `[TenantDeletion] Phone id of tenant ${tenantId} is also held by another tenant; call data kept`,
      );
      return;
    }

    await db.waCallTranscript.deleteMany({
      where: { call: { businessPhoneId: phoneId } },
    });
    await db.waCallRecording.deleteMany({
      where: { call: { businessPhoneId: phoneId } },
    });
    await db.waCallPermission.deleteMany({
      where: { businessPhoneId: phoneId },
    });
    await db.waPhoneCallSetting.deleteMany({
      where: { businessPhoneId: phoneId },
    });
    await db.waCall.deleteMany({ where: { businessPhoneId: phoneId } });
  });

  // 3b. WhatsApp connection. Deleted only after calling succeeded. If calling failed the
  // row is kept (a retry needs the phone id) but its secrets are wiped right away.
  await runStep("whatsapp", async () => {
    if (callingOk) {
      await db.tenantWhatsApp.deleteMany({ where: { tenantId } });
    } else {
      await db.tenantWhatsApp.updateMany({
        where: { tenantId },
        data: {
          whatsappAccessToken: null,
          whatsappPin: null,
          whatsappVerifyToken: null,
        },
      });
    }
  });

  // 4. Contacts, Tags & Mappings
  await runStep("contacts", async () => {
    await db.contactTagMapping.deleteMany({
      where: { contact: { tenantId } },
    });
    await db.userTagMapping.deleteMany({ where: { tag: { tenantId } } });
    await db.contactProviderMapping.deleteMany({
      where: { contact: { tenantId } },
    });
    await db.contact.deleteMany({ where: { tenantId } });
    await db.tag.deleteMany({ where: { tenantId } });
  });

  // 5. Conversations & Messages
  await runStep("conversations", async () => {
    await db.message.deleteMany({ where: { conversation: { tenantId } } });
    await db.conversationActivity.deleteMany({
      where: { conversation: { tenantId } },
    });
    await db.autoReopenConfig.deleteMany({ where: { tenantId } });
    await db.conversation.deleteMany({ where: { tenantId } });
  });

  // 6. Integrations (Sheets, Webhooks)
  await runStep("integrations", async () => {
    await db.sheetField.deleteMany({ where: { tenantId } });
    await db.googleSheetConnection.deleteMany({ where: { tenantId } });
    await db.webhookEvent.deleteMany({ where: { tenantId } });
  });

  // 7. Media Assets & Notifications
  await runStep("media_and_notifications", async () => {
    await db.mediaAsset.deleteMany({ where: { tenantId } });
    await db.notification.deleteMany({ where: { tenantId } });
  });

  // 8. E-commerce & Orders
  await runStep("orders", async () => {
    await db.orderItem.deleteMany({ where: { order: { tenantId } } });
    await db.order.deleteMany({ where: { tenantId } });
    await db.ecommerceOrder.deleteMany({ where: { tenantId } });
    await db.wooCommerceConnection.deleteMany({ where: { tenantId } });
  });

  // 9. Shopify. The connection holds the access token, so it goes first: the token is
  // gone even if a later statement fails.
  await runStep("shopify", async () => {
    await db.shopifyConnection.deleteMany({ where: { tenantId } });
    await db.backInStockSubscription.deleteMany({ where: { tenantId } });
    await db.shopifyProductImage.deleteMany({
      where: { product: { tenantId } },
    });
    await db.shopifyProductVariant.deleteMany({
      where: { product: { tenantId } },
    });
    await db.shopifyProduct.deleteMany({ where: { tenantId } });
  });

  // 10. Templates & Quick Replies
  await runStep("templates_quick_replies", async () => {
    await db.template.deleteMany({ where: { tenantId } });
    await db.quickReply.deleteMany({ where: { tenantId } });
  });

  // 11. Social & Zoho satellites (WhatsApp is handled in 3b)
  await runStep("satellites", async () => {
    await db.tenantSocial.deleteMany({ where: { tenantId } });
    await db.tenantZoho.deleteMany({ where: { tenantId } });
  });

  // 12. Tickets & Messages
  await runStep("tickets", async () => {
    await db.ticketMessage.deleteMany({ where: { ticket: { tenantId } } });
    await db.ticket.deleteMany({ where: { tenantId } });
  });

  // 13. Platform leads. (Enquiry is the public contact form: it has no tenant link,
  // so it is not part of a tenant's data.)
  await runStep("leads", async () => {
    await db.enterpriseLead.deleteMany({ where: { tenantId } });
  });

  // 14. Non-accounting Billing Satellites (Payments & Invoices are NEVER deleted)
  await runStep("billing_satellites", async () => {
    await db.tenantUsage.deleteMany({ where: { tenantId } });
    await db.tenantCreditPool.deleteMany({ where: { tenantId } });
    await db.subscriptionReminder.deleteMany({ where: { tenantId } });
    await db.cancellationSurvey.deleteMany({ where: { tenantId } });
  });

  // 15. Physical uploads from disk
  await runStep("media_files", async () => {
    await removeTenantMediaDirectories(tenantId);
  });

  return { failedSteps };
};

/**
 * Legacy export kept alive for data-deletion.job.js until B8.
 * A tenant with a failed erase step is NOT stamped contentErasedAt and keeps its
 * dataDeletionDate, so the next run retries it.
 */
export const purgeTenantWorkspaceData = async (
  tenantIds,
  { db = prisma } = {},
) => {
  if (!Array.isArray(tenantIds) || tenantIds.length === 0) {
    return { purged: 0, failed: [] };
  }
  let purged = 0;
  const failed = [];
  for (const id of tenantIds) {
    const { failedSteps } = await eraseTenantWorkspaceData(id, { db });
    if (failedSteps.length > 0) {
      failed.push({ tenantId: id, failedSteps });
      continue;
    }
    await db.tenantSubscription.updateMany({
      where: { tenantId: id },
      data: { dataDeletionDate: null },
    });
    await db.tenant.updateMany({
      where: { id },
      data: { contentErasedAt: new Date() },
    });
    purged += 1;
  }
  return { purged, failed };
};

/**
 * Legacy export kept alive for abandoned-accounts.job.js until B8.
 * A tenant with a failed erase step is NOT removed, so the next run retries it.
 */
export const deleteTenantsCompletely = async (
  tenantIds,
  { db = prisma } = {},
) => {
  if (!Array.isArray(tenantIds) || tenantIds.length === 0) {
    return { deleted: 0, failed: [] };
  }
  let deleted = 0;
  const failed = [];
  for (const id of tenantIds) {
    const { failedSteps } = await eraseTenantWorkspaceData(id, { db });
    if (failedSteps.length > 0) {
      failed.push({ tenantId: id, failedSteps });
      continue;
    }
    await db.user.deleteMany({ where: { tenantId: id } });
    await db.tenantSubscription.deleteMany({ where: { tenantId: id } });
    await db.tenant.deleteMany({ where: { id } });
    deleted += 1;
  }
  return { deleted, failed };
};
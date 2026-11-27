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

/**
 * Erases all operational and transactional workspace data belonging to a single tenant.
 * Run in isolated chunks so partial failures do not roll back successful tables.
 * Safe and idempotent — can be re-run on an already-erased tenant.
 */
export const eraseTenantWorkspaceData = async (tenantId) => {
  if (!tenantId) return;

  const runStep = async (stepName, fn) => {
    try {
      await fn();
    } catch (err) {
      logger.error(
        `[TenantDeletion] Erase step "${stepName}" failed for tenant ${tenantId}`,
        {
          error: err.message,
        },
      );
    }
  };

  // 1. Automation & FAQs
  await runStep("automation", async () => {
    await prisma.flowNode.deleteMany({ where: { flow: { tenantId } } });
    await prisma.keywordTrigger.deleteMany({ where: { tenantId } });
    await prisma.botFaq.deleteMany({ where: { tenantId } });
    await prisma.flow.deleteMany({ where: { tenantId } });
  });

  // 2. Broadcasts
  await runStep("broadcasts", async () => {
    await prisma.broadcastRecipient.deleteMany({
      where: { broadcast: { tenantId } },
    });
    await prisma.broadcastTag.deleteMany({
      where: { broadcast: { tenantId } },
    });
    await prisma.broadcast.deleteMany({ where: { tenantId } });
  });

  // 3. Calling & Recordings
  await runStep("calling", async () => {
    await prisma.waCallTranscript.deleteMany({ where: { call: { tenantId } } });
    await prisma.waCallRecording.deleteMany({ where: { call: { tenantId } } });
    await prisma.waCallPermission.deleteMany({ where: { tenantId } });
    await prisma.waPhoneCallSetting.deleteMany({ where: { tenantId } });
    await prisma.waCall.deleteMany({ where: { tenantId } });
  });

  // 4. Contacts, Tags & Mappings
  await runStep("contacts", async () => {
    await prisma.contactTagMapping.deleteMany({
      where: { contact: { tenantId } },
    });
    await prisma.userTagMapping.deleteMany({ where: { tag: { tenantId } } });
    await prisma.contactProviderMapping.deleteMany({
      where: { contact: { tenantId } },
    });
    await prisma.contact.deleteMany({ where: { tenantId } });
    await prisma.tag.deleteMany({ where: { tenantId } });
  });

  // 5. Conversations & Messages
  await runStep("conversations", async () => {
    await prisma.message.deleteMany({ where: { conversation: { tenantId } } });
    await prisma.conversationActivity.deleteMany({
      where: { conversation: { tenantId } },
    });
    await prisma.autoReopenConfig.deleteMany({ where: { tenantId } });
    await prisma.conversation.deleteMany({ where: { tenantId } });
  });

  // 6. Integrations (Sheets, Webhooks)
  await runStep("integrations", async () => {
    await prisma.sheetField.deleteMany({ where: { tenantId } });
    await prisma.googleSheetConnection.deleteMany({ where: { tenantId } });
    await prisma.webhookEvent.deleteMany({ where: { tenantId } });
  });

  // 7. Media Assets & Notifications
  await runStep("media_and_notifications", async () => {
    await prisma.mediaAsset.deleteMany({ where: { tenantId } });
    await prisma.notification.deleteMany({ where: { tenantId } });
  });

  // 8. E-commerce & Orders
  await runStep("orders", async () => {
    await prisma.orderItem.deleteMany({ where: { order: { tenantId } } });
    await prisma.order.deleteMany({ where: { tenantId } });
    await prisma.ecommerceOrder.deleteMany({ where: { tenantId } });
    await prisma.wooCommerceConnection.deleteMany({ where: { tenantId } });
  });

  // 9. Shopify
  await runStep("shopify", async () => {
    await prisma.backInStockSubscription.deleteMany({
      where: { shopifyProduct: { shopifyConnection: { tenantId } } },
    });
    await prisma.shopifyProductImage.deleteMany({
      where: { product: { shopifyConnection: { tenantId } } },
    });
    await prisma.shopifyProductVariant.deleteMany({
      where: { product: { shopifyConnection: { tenantId } } },
    });
    await prisma.shopifyProduct.deleteMany({
      where: { shopifyConnection: { tenantId } },
    });
    await prisma.shopifyConnection.deleteMany({ where: { tenantId } });
  });

  // 10. Templates & Quick Replies
  await runStep("templates_quick_replies", async () => {
    await prisma.template.deleteMany({ where: { tenantId } });
    await prisma.quickReply.deleteMany({ where: { tenantId } });
  });

  // 11. WhatsApp, Social & Zoho satellites
  await runStep("satellites", async () => {
    await prisma.tenantWhatsApp.deleteMany({ where: { tenantId } });
    await prisma.tenantSocial.deleteMany({ where: { tenantId } });
    await prisma.tenantZoho.deleteMany({ where: { tenantId } });
  });

  // 12. Tickets & Messages
  await runStep("tickets", async () => {
    await prisma.ticketMessage.deleteMany({ where: { ticket: { tenantId } } });
    await prisma.ticket.deleteMany({ where: { tenantId } });
  });

  // 13. Platform Leads & Inquiries
  await runStep("leads", async () => {
    await prisma.enterpriseLead.deleteMany({ where: { tenantId } });
    await prisma.enquiry.deleteMany({ where: { tenantId } });
  });

  // 14. Non-accounting Billing Satellites (Accounting Payments & Invoices are NEVER deleted)
  await runStep("billing_satellites", async () => {
    await prisma.tenantUsage.deleteMany({ where: { tenantId } });
    await prisma.tenantCreditPool.deleteMany({ where: { tenantId } });
    await prisma.subscriptionReminder.deleteMany({ where: { tenantId } });
    await prisma.cancellationSurvey.deleteMany({ where: { tenantId } });
  });

  // 15. Physical Uploads from disk
  await removeTenantMediaDirectories(tenantId);
};

/**
 * Legacy export kept alive for data-deletion.job.js until B8.
 */
export const purgeTenantWorkspaceData = async (tenantIds) => {
  if (!Array.isArray(tenantIds) || tenantIds.length === 0) return { purged: 0 };
  for (const id of tenantIds) {
    await eraseTenantWorkspaceData(id);
    await prisma.tenantSubscription.updateMany({
      where: { tenantId: id },
      data: { dataDeletionDate: null },
    });
    await prisma.tenant.updateMany({
      where: { id },
      data: { contentErasedAt: new Date() },
    });
  }
  return { purged: tenantIds.length };
};

/**
 * Legacy export kept alive for abandoned-accounts.job.js until B8.
 */
export const deleteTenantsCompletely = async (tenantIds) => {
  if (!Array.isArray(tenantIds) || tenantIds.length === 0)
    return { deleted: 0 };
  for (const id of tenantIds) {
    await eraseTenantWorkspaceData(id);
    await prisma.user.deleteMany({ where: { tenantId: id } });
    await prisma.tenantSubscription.deleteMany({ where: { tenantId: id } });
    await prisma.tenant.deleteMany({ where: { id } });
  }
  return { deleted: tenantIds.length };
};

// backend/src/cron/workers/webhook.worker.js (do not remove this comment)
import { Worker } from "bullmq";
import { QUEUE_NAME_WEBHOOK } from "../queues/webhook.queue.js";
import { redisConnection } from "../../config/redis.js";
import prisma from "../../config/prisma.js";
import {
  handleIncomingMessage,
  sendMessageService,
} from "../../modules/messages/message.service.js";
import { createNotification } from "../../modules/notifications/notification.service.js";
import { emitToTenant, emitToUser } from "../../lib/socket.js";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  isNewWebhookEvent as claimWebhookEvent,
  releaseWebhookEvent,
} from "../../lib/idempotency.js";
import { dlqQueue } from "../queues/dlq.queue.js";
import { generateSignedUrl } from "../../lib/utils/signed.url.js";
import { decrypt } from "../../lib/crypto.js";
import { sendTemplateStatusEmail } from "../../modules/email/index.js";
import flowEngine from "../../modules/automation/flowEngine.service.js";
import fs from "fs";
import path from "path";
import https from "https";
import http from "http";
import { GRAPH_BASE_URL } from "../../config/meta.js";
import {
  handleCallEvents,
  handleCallPermissionReply,
  handleAccountSettingsUpdate,
} from "../../modules/whatsapp/call.webhook.js";
import { updateWooCommerceOrderStatus } from "../../modules/woocommerce/woocommerce.service.js";
import { parseWooReviewRating } from "../../modules/woocommerce/woocommerce.orderLifecycle.js";

// -------------------------------------------------------------
// META MEDIA & AVATAR PERSISTENCE HELPER
// Downloads ephemeral CDN links (fbcdn.net) to local storage
// -------------------------------------------------------------
export const downloadMetaMediaFromUrl = async ({
  url,
  type,
  tenantId,
  contactId,
}) => {
  try {
    const saveDir = path.join(
      process.cwd(),
      "uploads",
      "tenants",
      tenantId,
      "contacts",
      String(contactId),
      "inbound",
    );
    if (!fs.existsSync(saveDir)) {
      fs.mkdirSync(saveDir, { recursive: true });
    }

    const extMap = {
      image: ".jpg",
      avatar: ".jpg",
      video: ".mp4",
      audio: ".mp3",
      file: ".bin",
      ig_reel: ".mp4",
      reel: ".mp4",
      story_mention: ".jpg",
    };
    const ext = extMap[type] || ".bin";
    const filename = `${Date.now()}_meta_${type}${ext}`;
    const localPath = path.join(saveDir, filename);

    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(localPath, buffer);

    const relativePath = path
      .join(
        "uploads",
        "tenants",
        tenantId,
        "contacts",
        String(contactId),
        "inbound",
        filename,
      )
      .replace(/\\/g, "/");

    const publicUrl =
      process.env.BASE_URL &&
      process.env.BASE_URL.startsWith("http") &&
      !process.env.BASE_URL.includes("localhost")
        ? `${process.env.BASE_URL.replace(/\/+$/, "")}/${relativePath}`
        : `/${relativePath}`;

    return {
      publicUrl,
      fileName: filename,
      fileSize: buffer.length,
      localPath,
    };
  } catch (err) {
    console.warn(
      `?? Meta media download failed for ${url}, falling back to original URL:`,
      err.message,
    );
    return {
      publicUrl: url,
      fileName: `${type}_attachment`,
      fileSize: null,
      localPath: null,
    };
  }
};

// -------------------------------------------------------------
// UNIFIED ZOHO AUTO-SYNC TRIGGER (Preference-scoped)
// Routes newly created contacts to EITHER Contacts OR Leads
// based on tenant's syncDestination preference � never both.
// -------------------------------------------------------------
const triggerZohoAutoSyncForNewContact = async (tenantId, contact) => {
  try {
    const { getTenantZohoPreferences, autoSyncContactToZoho } =
      await import("../../modules/zoho/crm/zoho.contact.service.js");
    const prefs = await getTenantZohoPreferences(tenantId);

    if (!prefs?.autoSyncNewContacts) return;

    if (prefs.syncDestination === "LEADS") {
      const { createZohoLead } =
        await import("../../modules/zoho/crm/zoho.lead.service.js");
      createZohoLead(tenantId, contact).catch((err) => {
        console.error("?? [WebhookWorker] createZohoLead failed:", err.message);
      });
    } else {
      autoSyncContactToZoho(tenantId, contact.id).catch((err) => {
        console.error(
          "?? [WebhookWorker] autoSyncContactToZoho failed:",
          err.message,
        );
      });
    }
  } catch (err) {
    console.error("?? [WebhookWorker] Zoho trigger error:", err.message);
  }
};

// -------------------------------------------------------------
// SUBSCRIPTION OPERATIONAL HELPER (evaluateAccess, tenant-level)
// -------------------------------------------------------------
import { evaluateAccess, SUBSCRIPTION } from "../../lib/access/index.js";

// WK1: one source of truth. canUseApp is false for BLOCKED/DELETED accounts, tenants
// with no plan (NONE) and EXPIRED subscriptions. The row passed in is the merged
// tenant + subscription object the callers already build. mustChangePassword is the
// owner's personal flag, not a tenant state, so it is ignored here.
// Returns "FULL" (run everything), "STORE_ONLY" (subscription expired: save the
// message and nothing else) or false (blocked, deleted, no plan: drop).
export const isTenantSubscriptionOperational = (tenant, now = new Date()) => {
  if (!tenant || tenant.deletedAt) return false;
  try {
    const access = evaluateAccess(
      { ...tenant, mustChangePassword: false },
      { ...tenant, subscriptionStatus: tenant.subscriptionStatus ?? "NONE" },
      now,
    );
    if (access.canUseApp === true) return "FULL";
    if (
      access.state === "BILLING_ONLY" &&
      access.subscriptionState === SUBSCRIPTION.EXPIRED
    ) {
      return "STORE_ONLY";
    }
    return false;
  } catch (err) {
    console.error("[WebhookWorker] evaluateAccess failed, treating as inactive:", err?.message);
    return false;
  }
};

// -------------------------------------------------------------
// FACEBOOK MESSENGER & INSTAGRAM PROCESSOR
// -------------------------------------------------------------
// Each job remembers the dedupe keys it claims. If the job throws, the keys that
// were not finished are released so the retry is processed, not skipped.
const claimStore = new AsyncLocalStorage();

const isNewWebhookEvent = async (eventId) => {
  const isNew = await claimWebhookEvent(eventId);
  if (isNew) claimStore.getStore()?.add(eventId);
  return isNew;
};

// Call once the message is safely saved: a later failure must not release the key,
// or the retry would try to save the message again.
const markClaimDone = (eventId) => {
  claimStore.getStore()?.delete(eventId);
};

const runWithClaims = async (fn) => {
  const open = new Set();
  try {
    return await claimStore.run(open, fn);
  } catch (err) {
    await Promise.all([...open].map((key) => releaseWebhookEvent(key)));
    throw err;
  }
};

export const processMetaPageOrInstagramJob = (job, body) =>
  runWithClaims(() => runMetaPageOrInstagramJob(job, body));

export const processWebhookJob = (job) =>
  runWithClaims(() => runWebhookJob(job));

const runMetaPageOrInstagramJob = async (job, body) => {
  const isInstagram = body.object === "instagram";
  const channel = isInstagram ? "INSTAGRAM" : "MESSENGER";

  const entries = body.entry || [];
  for (const entry of entries) {
    const entryId = String(entry.id); // Page ID or IGBA ID

    // Find tenant by facebookPageId or instagramAccountId
    let _metaRow = await prisma.tenant.findFirst({
      where: isInstagram
        ? {
            social: {
              OR: [
                { instagramAccountId: entryId },
                { facebookPageId: entryId },
              ],
            },
          }
        : { social: { facebookPageId: entryId } },
      include: { social: true, subscription: true },
    });
    let tenant = _metaRow
      ? { ..._metaRow, ..._metaRow.social, ..._metaRow.subscription }
      : null;

    if (!tenant) {
      console.warn(
        `?? [Meta Webhook] No tenant found for ${channel} entry ID: ${entryId}`,
      );
      continue;
    }

    const subStatus = tenant.subscriptionStatus;
    const isActive = isTenantSubscriptionOperational(tenant);

    if (!isActive) {
      console.log(
        `?? [Meta Webhook] Ignored for tenant ${tenant.id} - inactive subscription: ${subStatus}`,
      );
      continue;
    }

    // Process messaging events (could be in messaging array or standby array)
    const storeOnly = isActive === "STORE_ONLY";
    const messagingEvents = entry.messaging || entry.standby || [];
    for (const messagingEvent of messagingEvents) {
      // Expired subscription: only new inbound messages are stored. Echoes, deletions
      // and receipts are skipped.
      if (
        storeOnly &&
        (messagingEvent.message?.is_echo ||
          messagingEvent.message?.is_deleted ||
          messagingEvent.delivery ||
          messagingEvent.read)
      ) {
        continue;
      }
      // 1. Echo Event Filtering (Ignore messages sent by Page/Agent)
      if (messagingEvent.message?.is_echo) {
        console.log(
          `?? [Meta Webhook] Skipping echo event for message ${messagingEvent.message?.mid}`,
        );
        continue;
      }

      // 2. Instagram Message Deletion (is_deleted: true)
      if (messagingEvent.message?.is_deleted) {
        const mid = messagingEvent.message.mid;
        console.log(
          `??? [Meta Webhook] Handling Instagram deleted message: ${mid}`,
        );
        await prisma.message.updateMany({
          where: { wamid: mid },
          data: {
            isDeleted: true,
            deletedAt: new Date(),
            text: "[Message deleted]",
          },
        });
        emitToTenant(tenant.id, "message_status_update", {
          wamid: mid,
          isDeleted: true,
          text: "[Message deleted]",
        });
        continue;
      }

      // 3. Delivery Receipts (Messenger Only)
      if (messagingEvent.delivery && channel === "MESSENGER") {
        const mids = messagingEvent.delivery.mids || [];
        if (mids.length > 0) {
          console.log(
            `?? [Meta Webhook] Messenger delivery receipt for mids:`,
            mids,
          );
          await prisma.message.updateMany({
            where: { wamid: { in: mids } },
            data: { status: "delivered", deliveredAt: new Date() },
          });

          for (const mid of mids) {
            emitToTenant(tenant.id, "message_status_update", {
              wamid: mid,
              status: "delivered",
              deliveredAt: new Date(),
            });
          }
        }
        continue;
      }

      // 4. Read Receipts: Instagram (specific mid) vs Messenger (watermark timestamp)
      if (messagingEvent.read) {
        if (channel === "INSTAGRAM" && messagingEvent.read.mid) {
          const mid = messagingEvent.read.mid;
          console.log(
            `??? [Meta Webhook] Instagram read receipt for mid: ${mid}`,
          );
          await prisma.message.updateMany({
            where: { wamid: mid, direction: "OUTBOUND" },
            data: { status: "read", readAt: new Date(), isRead: true },
          });
          emitToTenant(tenant.id, "message_status_update", {
            wamid: mid,
            status: "read",
            readAt: new Date(),
          });
        } else if (channel === "MESSENGER" && messagingEvent.read.watermark) {
          const watermark = new Date(messagingEvent.read.watermark);
          const senderId = String(messagingEvent.sender?.id || "");
          console.log(
            `??? [Meta Webhook] Messenger read receipt watermark: ${watermark.toISOString()} for sender: ${senderId}`,
          );

          const contact = await prisma.contact.findFirst({
            where: {
              tenantId: tenant.id,
              channel: "MESSENGER",
              channelId: senderId,
            },
          });

          if (contact) {
            const conversation = await prisma.conversation.findFirst({
              where: { contactId: contact.id, tenantId: tenant.id },
            });

            if (conversation) {
              await prisma.message.updateMany({
                where: {
                  conversationId: conversation.id,
                  direction: "OUTBOUND",
                  createdAt: { lte: watermark },
                  status: { not: "read" },
                },
                data: { status: "read", readAt: new Date(), isRead: true },
              });

              emitToTenant(tenant.id, "conversation_read_update", {
                conversationId: conversation.id,
                channel: "MESSENGER",
                watermark,
              });
            }
          }
        }
        continue;
      }

      // 5. Inbound Message or Postback Handling
      if (messagingEvent.message || messagingEvent.postback) {
        const messageId =
          messagingEvent.message?.mid ||
          messagingEvent.postback?.mid ||
          `meta_${Date.now()}_${Math.random().toString(36).substring(7)}`;

        const isNew = await isNewWebhookEvent(`msg:${messageId}`);
        if (!isNew) {
          console.log(
            `?? [Dedup] Skipping duplicate ${channel} message: ${messageId}`,
          );
          continue;
        }

        const senderId = String(messagingEvent.sender.id);
        let text = messagingEvent.message?.text || null;
        let type = "TEXT";
        let mediaUrl = null;
        let mediaName = null;
        let mediaSize = null;
        let caption = null;

        // Handle Postbacks (Buttons / Quick replies)
        if (messagingEvent.postback) {
          text =
            messagingEvent.postback.title ||
            messagingEvent.postback.payload ||
            "Action clicked";
          type = "TEXT";
        }

        // Handle Instagram Unsupported message flag
        if (messagingEvent.message?.is_unsupported) {
          text = "[Unsupported message type]";
          type = "TEXT";
        }

        // Handle Attachments (Images, Videos, Reels, Audio, Ephemeral)
        const attachment = messagingEvent.message?.attachments?.[0];
        if (attachment) {
          if (attachment.type === "ephemeral" || !attachment.payload?.url) {
            mediaUrl = null;
            text = "[Disappearing media � cannot be retrieved]";
            type = "TEXT";
          } else {
            const downloaded = await downloadMetaMediaFromUrl({
              url: attachment.payload.url,
              type: attachment.type,
              tenantId: tenant.id,
              contactId: senderId,
            });
            mediaUrl = downloaded.publicUrl;
            mediaName = downloaded.fileName;
            mediaSize = downloaded.fileSize;

            type =
              attachment.type === "image" || attachment.type === "story_mention"
                ? "IMAGE"
                : attachment.type === "video" ||
                    attachment.type === "ig_reel" ||
                    attachment.type === "reel"
                  ? "VIDEO"
                  : attachment.type === "audio"
                    ? "AUDIO"
                    : "FILE";

            if (!text && attachment.payload?.title) {
              caption = attachment.payload.title;
            }
          }
        }

        if (!text && !mediaUrl) {
          text = "[Attachment]";
        }

        // 6. Contact Lookup or Profile Fetching
        let contact = await prisma.contact.findUnique({
          where: {
            tenantId_channel_channelId: {
              tenantId: tenant.id,
              channel,
              channelId: senderId,
            },
          },
        });

        let profileName =
          channel === "INSTAGRAM" ? "Instagram User" : "Facebook User";
        let profileAvatar = null;
        let contactUsername = null;

        if (
          !contact ||
          contact.name === "Instagram User" ||
          contact.name === "Facebook User"
        ) {
          if (tenant.facebookPageAccessToken) {
            try {
              const token = decrypt(tenant.facebookPageAccessToken);
              const fields =
                channel === "INSTAGRAM"
                  ? "name,username,profile_pic"
                  : "name,first_name,last_name,profile_pic";

              const res = await fetch(
                `${GRAPH_BASE_URL}/${senderId}?fields=${fields}&access_token=${token}`,
              );
              if (res.ok) {
                const data = await res.json();
                profileName =
                  data.name ||
                  `${data.first_name || ""} ${data.last_name || ""}`.trim() ||
                  profileName;
                contactUsername = data.username || null;

                if (data.profile_pic) {
                  const avatarData = await downloadMetaMediaFromUrl({
                    url: data.profile_pic,
                    type: "avatar",
                    tenantId: tenant.id,
                    contactId: senderId,
                  });
                  profileAvatar = avatarData.publicUrl;
                }
              }
            } catch (err) {
              console.warn(
                `?? Profile fetch failed for ${senderId}:`,
                err.message,
              );
            }
          }
        }

        // Upsert Contact with composite unique key
        // A blocked contact can never be saved. Drop quietly: throwing would retry 3 times into the DLQ.
        if (contact?.isBlocked) {
          markClaimDone(`msg:${messageId}`);
          console.log(`[Meta Webhook] Dropped message from blocked contact ${senderId}`);
          continue;
        }
        const isNewContact = !contact;
        contact = await prisma.contact.upsert({
          where: {
            tenantId_channel_channelId: {
              tenantId: tenant.id,
              channel,
              channelId: senderId,
            },
          },
          update: {
            ...(profileName !== "Instagram User" &&
            profileName !== "Facebook User"
              ? { name: profileName }
              : {}),
            ...(contactUsername ? { username: contactUsername } : {}),
            ...(profileAvatar ? { avatarUrl: profileAvatar } : {}),
          },
          create: {
            tenantId: tenant.id,
            channel,
            channelId: senderId,
            username: contactUsername,
            name: profileName,
            avatarUrl: profileAvatar,
            phone: null,
          },
        });

        // -- Preference-scoped Zoho auto-sync for new social contacts --
        if (isNewContact) {
          if (!storeOnly) await triggerZohoAutoSyncForNewContact(tenant.id, contact);
        }

        // 7. Save message via handleIncomingMessage
        const result = await handleIncomingMessage({
      storeOnly,
          contactId: contact.id,
          tenantId: tenant.id,
          text,
          type,
          mediaUrl,
          mediaName,
          mediaSize,
          caption,
          isNewContact,
          wamid: messageId,
          channel,
        });

        markClaimDone(`msg:${messageId}`);
        if (storeOnly) {
          continue;
        }
        // 8. Emit new_message to Socket.IO tenant room
        emitToTenant(tenant.id, "new_message", {
          conversationId: result.conversation.id,
          channel,
          isNewConversation: isNewContact,
          message: {
            id: result.message.id,
            type: result.message.type,
            text: result.message.text,
            senderId: result.message.senderId,
            senderType: "CONTACT",
            direction: "INBOUND",
            isFromCustomer: true,
            mediaUrl: result.message.mediaUrl,
            mediaName: result.message.mediaName,
            mediaSize: result.message.mediaSize,
            mediaMimeType: result.message.mediaMimeType,
            caption: result.message.caption,
            createdAt: result.message.createdAt,
            channel,
          },
          contact: {
            id: contact.id,
            name: contact.name,
            username: contact.username,
            avatarUrl: contact.avatarUrl,
            channel: contact.channel,
          },
        });
      }
    }
  }
};

// -------------------------------------------------------------
// WOOCOMMERCE COD VERIFICATION BUTTON HANDLER
// Button IDs: CONFIRM_COD_{orderNumber}_{wooOrderId}
//             CANCEL_COD_{orderNumber}_{wooOrderId}
// -------------------------------------------------------------
const processWooCodButtonReply = async ({ tenantId, contact, buttonId }) => {
  const isConfirm = buttonId.startsWith("CONFIRM_COD_");
  const isCancel = buttonId.startsWith("CANCEL_COD_");
  if (!isConfirm && !isCancel) return;

  const prefix = isConfirm ? "CONFIRM_COD_" : "CANCEL_COD_";
  const remainder = buttonId.slice(prefix.length);
  const lastUnderscore = remainder.lastIndexOf("_");

  if (lastUnderscore === -1) {
    console.warn(`?? [Woo COD] Unparseable button id: ${buttonId}`);
    return;
  }

  const orderNumber = remainder.slice(0, lastUnderscore);
  const wooOrderId = remainder.slice(lastUnderscore + 1);

  if (!orderNumber || !wooOrderId) {
    console.warn(`?? [Woo COD] Missing orderNumber/wooOrderId in: ${buttonId}`);
    return;
  }

  const newStatus = isConfirm ? "processing" : "cancelled";
  const note = isConfirm
    ? `Customer confirmed COD order #${orderNumber} via WhatsApp`
    : `Customer cancelled COD order #${orderNumber} via WhatsApp`;

  console.log(
    `?? [Woo COD] ${isConfirm ? "CONFIRM" : "CANCEL"} order #${orderNumber} (WC #${wooOrderId}) ? ${newStatus}`,
  );

  // 1) Update live WooCommerce order (central backend � no PHP on tenant stores)
  await updateWooCommerceOrderStatus(tenantId, wooOrderId, newStatus, note);

  // 2) Mirror status on local ecommerceOrder row (best-effort)
  try {
    await prisma.ecommerceOrder.updateMany({
      where: {
        tenantId,
        source: "WOOCOMMERCE",
        OR: [
          { orderNumber: String(orderNumber) },
          { externalId: String(wooOrderId) },
          { externalOrderId: String(wooOrderId) },
        ],
      },
      data: {
        status: newStatus,
        updatedAt: new Date(),
      },
    });
  } catch (dbErr) {
    // Schema field names may differ slightly across envs � don't block the flow
    console.warn(
      `?? [Woo COD] Local ecommerceOrder mirror skipped: ${dbErr.message}`,
    );
  }

  // 3) WhatsApp confirmation reply (dual-mode via sendMessageService)
  const replyText = isConfirm
    ? `? Thank you! Your COD order *#${orderNumber}* has been confirmed and will be processed shortly.`
    : `? Your COD order *#${orderNumber}* has been cancelled as requested. If this was a mistake, please reply here and we�ll help.`;

  await sendMessageService({
    contactId: contact.id,
    tenantId,
    senderId: null,
    senderType: "SYSTEM",
    text: replyText,
  });

  console.log(`? [Woo COD] Order #${orderNumber} handled ? ${newStatus}`);
};

// -------------------------------------------------------------
// MAIN JOB PROCESSOR
// -------------------------------------------------------------
const runWebhookJob = async (job) => {
  const body = job.data;
  if (!body) return;

  // Handle Facebook Messenger and Instagram Direct Webhooks
  if (body.object === "page" || body.object === "instagram") {
    return await runMetaPageOrInstagramJob(job, body);
  }

  if (body.object !== "whatsapp_business_account") return;

  const entry = body.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value;
  const message = value?.messages?.[0];
  const statusUpdate = value?.statuses?.[0];



  const phoneId = value?.metadata?.phone_number_id || value?.phone_number_id;
  const wabaId = entry?.id;
  let tenant = null;
  const _waInc = { whatsapp: true, subscription: true };
  if (phoneId) {
    const _r = await prisma.tenant.findFirst({
      where: { whatsapp: { whatsappPhoneId: String(phoneId) } },
      include: _waInc,
    });
    if (_r) tenant = { ..._r, ..._r.whatsapp, ..._r.subscription };
  }
  if (!tenant && wabaId) {
    const _r = await prisma.tenant.findFirst({
      where: { whatsapp: { whatsappWabaId: String(wabaId) } },
      include: _waInc,
    });
    if (_r) tenant = { ..._r, ..._r.whatsapp, ..._r.subscription };
  }

  // -----------------------------------------------------------
  // Handle WhatsApp Calls Webhooks (Phase 2)
  // -----------------------------------------------------------
  const isCallEvent =
    change?.field === "calls" ||
    change?.field === "call_recordings" ||
    change?.field === "call_recording" ||
    Boolean(value?.calls) ||
    Boolean(value?.call) ||
    Boolean(value?.call_id) ||
    Boolean(value?.call_recordings) ||
    Boolean(value?.call_recording) ||
    Boolean(value?.recordings) ||
    Boolean(value?.recording) ||
    Boolean(value?.call_transcriptions) ||
    Boolean(value?.call_transcription) ||
    Boolean(
      value?.statuses &&
      value.statuses.some(
        (s) => s.id?.startsWith("wacid.") || s.type === "call",
      ),
    ) ||
    (value?.event && ["connect", "terminate"].includes(value.event));

  if (isCallEvent) {
    console.log(
      `?? [WebhookWorker] Processing Call Event (Field: ${change?.field}) for Tenant: ${tenant?.id || "none"}`,
    );
    if (isTenantSubscriptionOperational(tenant) === "FULL") {
      await handleCallEvents(value, tenant);
    } else {
      console.log("[WebhookWorker] Call event ignored: tenant is not fully active");
    }
    if (!value?.messages) return; // if it only contains call data, return.
  }

  if (change?.field === "account_settings_update") {
    await handleAccountSettingsUpdate(value);
    return;
  }

  // -----------------------------------------------------------
  // A0. Handle Template Status Updates (Meta approval/rejection)
  // -----------------------------------------------------------
  const isTemplateStatusEvent =
    change?.field === "message_template_status_update" ||
    (value?.event && value?.message_template_name);

  if (isTemplateStatusEvent) {
    const wabaId = entry?.id;
    const event = value?.event; // 'APPROVED' | 'REJECTED' | 'PAUSED' | 'PENDING_DELETION' | 'DISABLED'
    const templateName = value?.message_template_name;
    const language = value?.message_template_language || "en_US";
    const metaTemplateId = value?.message_template_id
      ? String(value.message_template_id)
      : null;
    const reason = value?.reason;

    const templateEventId = `template_status:${wabaId}:${templateName}:${language}:${event}`;
    const isNew = await isNewWebhookEvent(templateEventId);

    if (!isNew) {
      console.log(
        `?? [Dedup] Skipping duplicate template status event: ${templateEventId}`,
      );
      return;
    }

    console.log(
      `?? [Webhook] Processing template status update: "${templateName}" (${language}) -> ${event} [WABA: ${wabaId}]`,
    );

    // 1. Find Tenant by whatsappWabaId
    let tenant = null;
    if (wabaId) {
      const _r = await prisma.tenant.findFirst({
        where: { whatsapp: { whatsappWabaId: String(wabaId) } },
        include: { whatsapp: true, subscription: true },
      });
      if (_r) tenant = { ..._r, ..._r.whatsapp, ..._r.subscription };
    }

    // 2. Find Template in DB
    let template = null;
    if (tenant) {
      template = await prisma.template.findUnique({
        where: {
          name_language_tenantId: {
            name: templateName,
            language: language,
            tenantId: tenant.id,
          },
        },
      });
    }

    if (!template && metaTemplateId) {
      template = await prisma.template.findFirst({
        where: { metaTemplateId: String(metaTemplateId) },
      });
      if (template && !tenant) {
        tenant = await prisma.tenant.findUnique({
          where: { id: template.tenantId },
        });
      }
    }

    if (template && tenant) {
      // Status is always saved. The socket and the email go only to active tenants.
      const _tn = await prisma.tenant.findUnique({
        where: { id: tenant.id },
        include: { whatsapp: true, subscription: true },
      });
      const canNotify = _tn
        ? isTenantSubscriptionOperational({ ..._tn, ..._tn.whatsapp, ..._tn.subscription }) === "FULL"
        : false;
      let newStatus = "PENDING";
      if (event === "APPROVED") newStatus = "APPROVED";
      else if (event === "REJECTED") newStatus = "REJECTED";
      else if (event === "PAUSED") newStatus = "PAUSED";
      else if (event === "PENDING_DELETION" || event === "DELETED")
        newStatus = "DELETED";
      else if (event === "DISABLED") newStatus = "DISABLED";

      await prisma.template.update({
        where: { id: template.id },
        data: {
          status: newStatus,
          ...(metaTemplateId ? { metaTemplateId } : {}),
        },
      });

      console.log(
        `? Template "${template.name}" status updated to ${newStatus} for tenant ${tenant.id}`,
      );

      // Emit live socket event to tenant room
      if (canNotify) emitToTenant(tenant.id, "template_status_update", {
        templateId: template.id,
        name: template.name,
        language: template.language,
        status: newStatus,
        reason: reason || null,
        category: template.category,
        headerType: template.headerType,
      });

      // Send email notification on approval (or rejection)
      const recipientEmail = canNotify ? tenant.email : null;
      if (
        recipientEmail &&
        (newStatus === "APPROVED" || newStatus === "REJECTED")
      ) {
        await sendTemplateStatusEmail({
          toEmail: recipientEmail,
          tenantName: tenant.tenantName || tenant.firstName || "Valued Partner",
          templateName: template.name,
          language: template.language,
          category: template.category,
          headerType: template.headerType,
          status: newStatus,
          reason: reason || null,
        });
      }
    } else {
      console.warn(
        `?? Template "${templateName}" (${language}) not found in DB for WABA ${wabaId}`,
      );
    }

    return; // template status handled, stop here
  }

  // -----------------------------------------------------------
  // A. Handle Delivery Status Receipts (unchanged - working ?)
  // -----------------------------------------------------------
  if (statusUpdate) {
    const wamid = statusUpdate.id;
    const status = statusUpdate.status;

    const statusEventId = `status:${wamid}:${status}`;
    const isNew = await isNewWebhookEvent(statusEventId);

    if (!isNew) {
      console.log(`?? [Dedup] Skipping duplicate status: ${statusEventId}`);
      return;
    }

    console.log(`? [Dedup] Processing NEW status: ${statusEventId}`);

    const recipient = await prisma.broadcastRecipient.findUnique({
      where: { wamid },
      include: { broadcast: true },
    });

    if (recipient) {
      const currentStatus = recipient.status;
      let updatedStatus = currentStatus;
      const updateData = {};
      const broadcastIncrements = {};

      if (status === "delivered") {
        // State machine: Only advance to DELIVERED if not already READ or FAILED
        if (currentStatus !== "READ" && currentStatus !== "FAILED") {
          updatedStatus = "DELIVERED";
        }
        if (!recipient.deliveredAt) {
          updateData.deliveredAt = new Date();
        }
        if (currentStatus === "SENT" || currentStatus === "PENDING") {
          broadcastIncrements.delivered = { increment: 1 };
        }
      } else if (status === "read") {
        // State machine: Advance to READ (highest success state)
        if (currentStatus !== "FAILED") {
          updatedStatus = "READ";
        }
        if (!recipient.readAt) {
          updateData.readAt = new Date();
        }
        if (!recipient.deliveredAt) {
          updateData.deliveredAt = new Date();
        }
        if (currentStatus !== "READ") {
          broadcastIncrements.read = { increment: 1 };
          // If it was direct from SENT to READ without delivered webhook, also track delivered
          if (currentStatus === "SENT" || currentStatus === "PENDING") {
            broadcastIncrements.delivered = { increment: 1 };
          }
        }
      } else if (status === "failed") {
        updatedStatus = "FAILED";
        updateData.failedAt = new Date();
        const errObj = statusUpdate.errors?.[0];
        updateData.errorCode = errObj?.code ? String(errObj.code) : null;
        updateData.errorMessage =
          errObj?.details ||
          errObj?.message ||
          errObj?.title ||
          "Meta Send Failure";
        console.error(
          `? Meta webhook reported delivery failure for wamid ${wamid} (code ${errObj?.code}): ${updateData.errorMessage}`,
        );

        if (currentStatus !== "FAILED") {
          broadcastIncrements.failed = { increment: 1 };
        }
      }

      await prisma.broadcastRecipient.update({
        where: { wamid },
        data: { status: updatedStatus, ...updateData },
      });

      // Also keep corresponding conversation Message status in sync if wamid matches
      try {
        await prisma.message.updateMany({
          where: { wamid },
          data: {
            status: status,
            isRead: status === "read",
            ...(updateData.deliveredAt
              ? { deliveredAt: updateData.deliveredAt }
              : {}),
            ...(updateData.readAt ? { readAt: updateData.readAt } : {}),
            ...(updateData.failedAt ? { failedAt: updateData.failedAt } : {}),
            ...(updateData.errorCode
              ? { failureCode: parseInt(updateData.errorCode, 10) || null }
              : {}),
            ...(updateData.errorMessage
              ? { failureReason: updateData.errorMessage }
              : {}),
          },
        });
      } catch (err) {
        console.warn(
          `[webhookWorker] Could not sync message status for wamid ${wamid}:`,
          err.message,
        );
      }

      const broadcastId = recipient.broadcastId;
      let broadcast = recipient.broadcast;

      if (Object.keys(broadcastIncrements).length > 0) {
        broadcast = await prisma.broadcast.update({
          where: { id: broadcastId },
          data: broadcastIncrements,
        });
      }

      emitToTenant(recipient.broadcast.tenantId, "broadcast_update", {
        broadcastId,
        sent: broadcast.sent,
        delivered: broadcast.delivered,
        read: broadcast.read,
        failed: broadcast.failed,
        status: broadcast.status,
      });
    } else {
      // -- Handle 1-on-1 Message Status Receipt --
      const messageToUpdate = await prisma.message.findUnique({
        where: { wamid },
        include: { conversation: true },
      });
      if (messageToUpdate) {
        const msgUpdateData = {
          status,
          isRead: status === "read",
        };
        if (status === "delivered") msgUpdateData.deliveredAt = new Date();
        if (status === "read") msgUpdateData.readAt = new Date();
        if (status === "failed") {
          msgUpdateData.failedAt = new Date();
          msgUpdateData.failureCode = statusUpdate.errors?.[0]?.code || null;
          msgUpdateData.failureReason =
            statusUpdate.errors?.[0]?.title || "Send Failure";
        }
        await prisma.message.update({
          where: { wamid },
          data: msgUpdateData,
        });

        // Emit real-time tick update to frontend
        const tenantId = messageToUpdate.conversation?.tenantId;
        if (tenantId) {
          const statusPayload = {
            messageId: messageToUpdate.id,
            conversationId: messageToUpdate.conversationId,
            wamid,
            status,
            deliveredAt: msgUpdateData.deliveredAt || null,
            readAt: msgUpdateData.readAt || null,
            failureReason: msgUpdateData.failureReason || null,
          };

          emitToTenant(tenantId, "message_status_update", statusPayload);

          // Also emit to assigned agent's user room (for mobile app)
          const conversation = await prisma.conversation.findUnique({
            where: { id: messageToUpdate.conversationId },
            select: {
              assignedTo: true,
              contact: { select: { assignedTo: true } },
            },
          });
          const assignedUserId =
            conversation?.assignedTo || conversation?.contact?.assignedTo;
          if (assignedUserId) {
            emitToUser(assignedUserId, "message_status_update", statusPayload);
          }
        }
      }
    }

    return; // ? status handled, stop here
  }

  // -----------------------------------------------------------
  // B. Handle Incoming Messages (TEXT + MEDIA)
  // -----------------------------------------------------------
  if (message) {
    const messageId = message.id;
    console.log("?? [META WEBHOOK INBOUND WAMID]:", messageId);

    // -- Idempotency check ----------------------------------
    const isNew = await isNewWebhookEvent(`msg:${messageId}`);
    if (!isNew) {
      console.log(`?? [Dedup] Skipping duplicate message: ${messageId}`);
      return;
    }
    console.log(`? [Dedup] Processing NEW message: ${messageId}`);

    // Reuse outer context tenant setup to bypass duplicate db hits
    if (!tenant) {
      console.log(`?? No tenant found for phoneId: ${phoneId}`);
      return;
    }

    const customerPhone = message.from;
    const messageType = message.type; // "text"|"image"|"video"|"audio"|"document"|"sticker"

    // -- Check subscription ---------------------------------
    const subStatus = tenant.subscriptionStatus;
    const isActive = isTenantSubscriptionOperational(tenant);

    if (!isActive) {
      console.log(
        `?? Webhook ignored for tenant ${tenant.id} - inactive subscription: ${subStatus}`,
      );
      return;
    }

    // -- Find or create contact -----------------------------
    const normalizedPhone = `+${customerPhone.replace(/^\+/, "")}`;

    let contact = await prisma.contact.findFirst({
      where: { phone: normalizedPhone, tenantId: tenant.id },
    });

    if (contact?.isBlocked) {
      markClaimDone(`msg:${messageId}`);
      console.log(`[WebhookWorker] Dropped message from blocked contact ${normalizedPhone}`);
      return;
    }
    const storeOnly = isActive === "STORE_ONLY";
    let isNewContact = false;

    if (!contact) {
      isNewContact = true;
      contact = await prisma.contact.create({
        data: {
          name: value.contacts?.[0]?.profile?.name || normalizedPhone,
          phone: normalizedPhone,
          tenantId: tenant.id,
          whatsappId: normalizedPhone.replace(/^\+/, "").slice(-10),
        },
      });
      console.log(`?? New contact: ${contact.name} (${normalizedPhone})`);
    } else {
      console.log(`?? Existing contact: ${contact.name} (${normalizedPhone})`);
    }

    // -- Extract message content based on type -------------
    let text = null;
    let type = "TEXT";
    let mediaUrl = null;
    let mediaName = null;
    let mediaSize = null;
    let mediaMimeType = null;
    let caption = null;

    let locLatitude = null;
    let locLongitude = null;
    let locName = null;
    let locAddress = null;

    // -- Handle Call Permission Reply ----------------------
    if (
      messageType === "interactive" &&
      message.interactive?.type === "call_permission_reply"
    ) {
      if (!storeOnly) await handleCallPermissionReply(message, tenant, phoneId);
      return;
    }

    // -- Handle Voicemail (audio with wacid prefix) -------
    if (messageType === "audio" && messageId.startsWith("wacid.")) {
      console.log(`??? [Webhook] Voicemail received for wacid: ${messageId}`);
      return;
    }

    // -- TEXT -----------------------------------------------
    if (messageType === "text") {
      text = message.text?.body;
      type = "TEXT";

      // -- IMAGE ----------------------------------------------
    } else if (messageType === "image") {
      const media = message.image;
      caption = media.caption || null;
      mediaMimeType = media.mime_type;
      type = "IMAGE";

      try {
        const downloaded = await downloadWhatsAppMedia({
          mediaId: media.id,
          mimeType: media.mime_type,
          fileName: null,
          tenantId: tenant.id,
          contactId: contact.id,
          accessToken: decrypt(tenant.whatsappAccessToken),
        });

        mediaUrl = downloaded.publicUrl;
        mediaName = downloaded.fileName;
        mediaSize = downloaded.fileSize;
      } catch (err) {
        console.error(`? Image download failed:`, err.message);
        text = "[Image - download failed]";
        type = "TEXT";
      }

      // -- VIDEO ----------------------------------------------
    } else if (messageType === "video") {
      const media = message.video;
      caption = media.caption || null;
      mediaMimeType = media.mime_type;
      type = "VIDEO";

      try {
        const downloaded = await downloadWhatsAppMedia({
          mediaId: media.id,
          mimeType: media.mime_type,
          fileName: null,
          tenantId: tenant.id,
          contactId: contact.id,
          accessToken: decrypt(tenant.whatsappAccessToken),
        });

        mediaUrl = downloaded.publicUrl;
        mediaName = downloaded.fileName;
        mediaSize = downloaded.fileSize;
      } catch (err) {
        console.error(`? Video download failed:`, err.message);
        text = "[Video - download failed]";
        type = "TEXT";
      }

      // -- AUDIO ----------------------------------------------
    } else if (messageType === "audio") {
      const media = message.audio;
      mediaMimeType = media.mime_type;
      type = "AUDIO";

      try {
        const downloaded = await downloadWhatsAppMedia({
          mediaId: media.id,
          mimeType: media.mime_type,
          fileName: null,
          tenantId: tenant.id,
          contactId: contact.id,
          accessToken: decrypt(tenant.whatsappAccessToken),
        });

        mediaUrl = downloaded.publicUrl;
        mediaName = downloaded.fileName;
        mediaSize = downloaded.fileSize;
      } catch (err) {
        console.error(`? Audio download failed:`, err.message);
        text = "[Audio - download failed]";
        type = "TEXT";
      }

      // -- DOCUMENT -------------------------------------------
    } else if (messageType === "document") {
      const media = message.document;
      caption = media.caption || null;
      mediaMimeType = media.mime_type;
      type = "FILE";

      try {
        const downloaded = await downloadWhatsAppMedia({
          mediaId: media.id,
          mimeType: media.mime_type,
          fileName: media.filename || null,
          tenantId: tenant.id,
          contactId: contact.id,
          accessToken: decrypt(tenant.whatsappAccessToken),
        });

        mediaUrl = downloaded.publicUrl;
        mediaName = media.filename || downloaded.fileName;
        mediaSize = downloaded.fileSize;
      } catch (err) {
        console.error(`? Document download failed:`, err.message);
        text = `[Document: ${media.filename || "file"} - download failed]`;
        type = "TEXT";
      }

      // -- STICKER --------------------------------------------
    } else if (messageType === "sticker") {
      const media = message.sticker;
      mediaMimeType = media.mime_type;
      type = "IMAGE";

      try {
        const downloaded = await downloadWhatsAppMedia({
          mediaId: media.id,
          mimeType: media.mime_type,
          fileName: "sticker",
          tenantId: tenant.id,
          contactId: contact.id,
          accessToken: decrypt(tenant.whatsappAccessToken),
        });

        mediaUrl = downloaded.publicUrl;
        mediaName = downloaded.fileName;
        mediaSize = downloaded.fileSize;
      } catch (err) {
        console.error(`? Sticker download failed:`, err.message);
        text = "[Sticker]";
        type = "TEXT";
      }

      // -- LOCATION -------------------------------------------
    } else if (messageType === "location") {
      const loc = message.location;
      type = "LOCATION";

      locLatitude = loc.latitude || null;
      locLongitude = loc.longitude || null;
      locName = loc.name || null;
      locAddress = loc.address || null;
      text =
        locLatitude && locLongitude
          ? `https://maps.google.com/?q=${locLatitude},${locLongitude}`
          : locAddress || locName || "Location Shared";

      console.log(
        `?? Location received: lat=${loc.latitude}, lng=${loc.longitude}, text="${text}"`,
      );

      // -- CONTACTS -------------------------------------------
    } else if (messageType === "contacts") {
      const sharedContacts = message.contacts || [];
      text = sharedContacts
        .map((sharedContact) => {
          const name =
            sharedContact.name?.formatted_name ||
            [
              sharedContact.name?.first_name,
              sharedContact.name?.last_name,
            ]
              .filter(Boolean)
              .join(" ") ||
            "Unknown";
          const phoneNumbers = (sharedContact.phones || [])
            .map((phone) => phone.phone || phone.wa_id)
            .filter(Boolean);

          return `?? Contact shared: ${name}${
            phoneNumbers.length ? `\n?? ${phoneNumbers.join(", ")}` : ""
          }`;
        })
        .join("\n\n");
      if (!text) {
        text = "?? Contact shared: Unknown";
      }
      type = "TEXT";

      // -- INTERACTIVE (Button / List replies) -----------------
    } else if (messageType === "interactive") {
      const interactiveType = message.interactive?.type;

      if (interactiveType === "button_reply") {
        text = message.interactive.button_reply.title;
        type = "TEXT";
        console.log(
          `??? Button clicked: "${text}" (id: ${message.interactive.button_reply.id})`,
        );
      } else if (interactiveType === "list_reply") {
        text = message.interactive.list_reply.title;
        type = "TEXT";
        console.log(
          `?? List selected: "${text}" (id: ${message.interactive.list_reply.id})`,
        );
      } else {
        console.log(`?? Unknown interactive type: ${interactiveType}`);
        return;
      }

      // -- ORDER (WhatsApp Cart / Commerce) -------------------
    } else if (messageType === "order") {
      const orderPayload = message.order;
      const catalogId =
        orderPayload?.catalog_id || tenant.whatsappCatalogId || null;
      const items = orderPayload?.product_items || [];
      const customerNote = orderPayload?.text || null;

      const currency = items[0]?.currency || "INR";
      const totalAmount = items.reduce(
        (sum, it) =>
          sum + Number(it.item_price || 0) * Number(it.quantity || 1),
        0,
      );

      const orderNumber = `ORD-${tenant.id.slice(-4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

      const formattedItems = items
        .map(
          (it) =>
            `� *${it.product_retailer_id}* (x${it.quantity}) � ${it.currency || currency} ${it.item_price}`,
        )
        .join("\n");
      text = `??? *Order Placed #${orderNumber}*\n\n?? *Items:*\n${formattedItems}\n\n?? *Total:* ${currency} ${totalAmount.toFixed(2)}${customerNote ? `\n\n?? *Note:* ${customerNote}` : ""}`;
      type = "ORDER";

      console.log(
        `??? [ORDER WEBHOOK] Received order ${orderNumber} with ${items.length} items. Total: ${currency} ${totalAmount}`,
      );
    } else {
      console.log(`?? Unsupported message type: ${messageType} - skipping`);
      return;
    }

    // -- Skip if nothing to save ----------------------------
    if (!text && !mediaUrl && !locLatitude) {
      console.log(`?? No content extracted from message type: ${messageType}`);
      return;
    }

    // -- Save message via service ---------------------------
    const result = await handleIncomingMessage({
      storeOnly,
      contactId: contact.id,
      tenantId: tenant.id,
      text,
      type,
      mediaUrl,
      mediaName,
      mediaSize,
      mediaMimeType,
      caption,
      isNewContact,
      locLatitude,
      locLongitude,
      locName,
      locAddress,
      wamid: messageId,
    });

    // -- Phase 4: Log message as Zoho Note --
    try {
      markClaimDone(`msg:${messageId}`);
      if (storeOnly) {
        console.log(
          `[WebhookWorker] Stored message ${messageId} for tenant ${tenant.id} (subscription expired, store only)`,
        );
        return;
      }
      const { logMessageAsZohoNote } =
        await import("../../modules/zoho/crm/zoho.note.service.js");
      logMessageAsZohoNote(tenant.id, contact.id, {
        direction: "INBOUND",
        senderType: "CONTACT",
        type,
        text,
        mediaName,
        caption,
        channel: "WhatsApp",
        locLatitude,
        locLongitude,
        locName,
        locAddress,
        createdAt: new Date(),
      }).catch(() => {});
    } catch (_) {}

    // -- Preference-scoped Zoho auto-sync for new WhatsApp contacts --
    if (isNewContact) {
      if (!storeOnly) await triggerZohoAutoSyncForNewContact(tenant.id, contact);
    }

    // -- WooCommerce Review Rating Detection --
    const reviewRating = parseWooReviewRating(text);
    if (reviewRating !== null) {
      const customerDigits = String(contact.phone || "").replace(/\D/g, "");
      const recentReviewRequests = await prisma.ecommerceOrder.findMany({
        where: {
          tenantId: tenant.id,
          source: "WOOCOMMERCE",
          status: {
            in: ["completed", "delivered", "wc-completed", "wc-delivered"],
          },
          reviewRequestedAt: {
            gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
          },
          reviewRating: null,
        },
        orderBy: { reviewRequestedAt: "desc" },
        take: 20,
      });
      const reviewOrder = recentReviewRequests.find((candidate) => {
        const orderDigits = String(candidate.customerPhone || "").replace(
          /\D/g,
          "",
        );
        return (
          orderDigits &&
          customerDigits &&
          (orderDigits === customerDigits ||
            orderDigits.endsWith(customerDigits.slice(-8)) ||
            customerDigits.endsWith(orderDigits.slice(-8)))
        );
      });

      if (reviewOrder) {
        await prisma.ecommerceOrder.updateMany({
          where: {
            id: reviewOrder.id,
            tenantId: tenant.id,
            reviewRating: null,
          },
          data: { reviewRating, reviewReceivedAt: new Date() },
        });
        console.log(
          `? [WooCommerce] Saved ${reviewRating}/5 review for order #${reviewOrder.orderNumber}`,
        );
      }
    }

    // -- WooCommerce COD Verification (CONFIRM_COD_ / CANCEL_COD_) --
    if (
      messageType === "interactive" &&
      message.interactive?.type === "button_reply"
    ) {
      const codButtonId = String(message.interactive.button_reply?.id || "");
      if (
        codButtonId.startsWith("CONFIRM_COD_") ||
        codButtonId.startsWith("CANCEL_COD_")
      ) {
        try {
          await processWooCodButtonReply({
            tenantId: tenant.id,
            contact,
            buttonId: codButtonId,
          });
        } catch (codErr) {
          console.error(
            `? [Woo COD] Button handler failed for ${codButtonId}:`,
            codErr.message,
          );
        }
      }
    }

    // -- Socket: emit to tenant room ------------------------
    emitToTenant(tenant.id, "new_message", {
      conversationId: result.conversation.id,
      message: {
        id: result.message.id,
        type: result.message.type,
        text: result.message.text,
        senderId: result.message.senderId,
        senderType: "CONTACT",
        direction: "INBOUND",
        isFromCustomer: true,
        mediaUrl: result.message.mediaUrl,
        mediaName: result.message.mediaName,
        mediaSize: result.message.mediaSize,
        mediaMimeType: result.message.mediaMimeType,
        caption: result.message.caption,
        locLatitude: result.message.locLatitude,
        locLongitude: result.message.locLongitude,
        locName: result.message.locName,
        locAddress: result.message.locAddress,
        createdAt: result.message.createdAt,
      },
    });

    // -- Save + Emit notification ---------------------------
    const notifMessage = text
      ? text.substring(0, 100)
      : `Sent a ${type.toLowerCase()}`;

    const notifTitle = `New message from ${contact.name}`;
    const notifMeta = {
      contactId: contact.id,
      conversationId: result.conversation.id,
      messageId: result.message.id,
    };

    try {
      const tenantNotif = await createNotification({
        tenantId: tenant.id,
        userId: null,
        type: "new_message",
        title: notifTitle,
        message: notifMessage,
        metadata: notifMeta,
      });

      emitToTenant(tenant.id, "new_notification", {
        notification: {
          id: tenantNotif.id,
          type: tenantNotif.type,
          title: tenantNotif.title,
          message: tenantNotif.message,
          isRead: tenantNotif.isRead,
          createdAt: tenantNotif.createdAt,
          metadata: tenantNotif.metadata,
        },
      });
      console.log(`?? Tenant notif saved+emitted: ${tenantNotif.id}`);
    } catch (err) {
      console.error("? Tenant notification failed:", err.message);
    }

    // -- Socket: emit to assigned user ----------------------
    if (contact.assignedTo) {
      emitToUser(contact.assignedTo, "new_message", {
        conversationId: result.conversation.id,
        message: {
          id: result.message.id,
          type: result.message.type,
          text: result.message.text,
          senderId: result.message.senderId,
          senderType: "CONTACT",
          direction: "INBOUND",
          isFromCustomer: true,
          mediaUrl: result.message.mediaUrl,
          mediaName: result.message.mediaName,
          mediaSize: result.message.mediaSize,
          mediaMimeType: result.message.mediaMimeType,
          caption: result.message.caption,
          locLatitude: result.message.locLatitude,
          locLongitude: result.message.locLongitude,
          locName: result.message.locName,
          locAddress: result.message.locAddress,
          createdAt: result.message.createdAt,
        },
      });

      try {
        const userNotif = await createNotification({
          tenantId: tenant.id,
          userId: contact.assignedTo,
          type: "new_message",
          title: notifTitle,
          message: notifMessage,
          metadata: notifMeta,
        });

        emitToUser(contact.assignedTo, "new_notification", {
          notification: {
            id: userNotif.id,
            type: userNotif.type,
            title: userNotif.title,
            message: userNotif.message,
            isRead: userNotif.isRead,
            createdAt: userNotif.createdAt,
            metadata: userNotif.metadata,
          },
        });
        console.log(`?? User notif saved+emitted to: ${contact.assignedTo}`);
      } catch (err) {
        console.error("? User notification failed:", err.message);
      }
    } else {
      console.log(`?? Contact unassigned - tenant room notified only`);
    }

    // -- Save Order in DB & Trigger Order Flow (if messageType === 'order') --
    if (messageType === "order") {
      try {
        const orderPayload = message.order;
        const catalogId =
          orderPayload?.catalog_id || tenant.whatsappCatalogId || null;
        const items = orderPayload?.product_items || [];
        const customerNote = orderPayload?.text || null;
        const currency = items[0]?.currency || "INR";
        const totalAmount = items.reduce(
          (sum, it) =>
            sum + Number(it.item_price || 0) * Number(it.quantity || 1),
          0,
        );

        const existingPendingOrder = await prisma.order.findFirst({
          where: {
            conversationId: result.conversation.id,
            status: "PENDING",
          },
          orderBy: { createdAt: "desc" },
        });

        const existingFlowData = result.conversation.flowData || {};
        const deliveryAddress =
          existingFlowData.deliveryAddress ||
          existingPendingOrder?.deliveryAddress ||
          null;

        let createdOrder;

        if (existingPendingOrder) {
          await prisma.orderItem
            .deleteMany({
              where: { orderId: existingPendingOrder.id },
            })
            .catch(() => null);

          createdOrder = await prisma.order.update({
            where: { id: existingPendingOrder.id },
            data: {
              catalogId,
              totalAmount,
              currency,
              customerNote,
              deliveryAddress:
                deliveryAddress || existingPendingOrder.deliveryAddress,
              wamid: messageId,
              items: {
                create: items.map((it) => ({
                  tenantId: tenant.id,
                  productRetailerId: it.product_retailer_id,
                  productName: it.product_retailer_id,
                  quantity: Number(it.quantity || 1),
                  itemPrice: Number(it.item_price || 0),
                  currency: it.currency || currency,
                })),
              },
            },
            include: {
              items: true,
            },
          });
          console.log(
            `? [ORDER UPDATED] Existing Order #${createdOrder.orderNumber} updated with items (ID: ${createdOrder.id})`,
          );
        } else {
          const orderMatch = text ? text.match(/#([A-Z0-9_-]+)/) : null;
          const orderNumber = orderMatch
            ? orderMatch[1]
            : `ORD-${tenant.id.slice(-4).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

          createdOrder = await prisma.order.create({
            data: {
              orderNumber,
              tenantId: tenant.id,
              conversationId: result.conversation.id,
              contactId: contact.id,
              catalogId,
              totalAmount,
              currency,
              customerNote,
              deliveryType: existingFlowData.deliveryType || null,
              deliveryAddress: deliveryAddress,
              deliveryName: existingFlowData.deliveryName || null,
              deliveryLat: existingFlowData.deliveryLat || null,
              deliveryLng: existingFlowData.deliveryLng || null,
              status: "PENDING",
              wamid: messageId,
              items: {
                create: items.map((it) => ({
                  tenantId: tenant.id,
                  productRetailerId: it.product_retailer_id,
                  productName: it.product_retailer_id,
                  quantity: Number(it.quantity || 1),
                  itemPrice: Number(it.item_price || 0),
                  currency: it.currency || currency,
                })),
              },
            },
            include: {
              items: true,
            },
          });
          console.log(
            `? [ORDER CREATED] New Order #${createdOrder.orderNumber} saved (ID: ${createdOrder.id})`,
          );
        }

        // -- Phase 4: Create Zoho Deal from order --
        try {
          const { createZohoDealFromOrder } =
            await import("../../modules/zoho/crm/zoho.deal.service.js");
          createZohoDealFromOrder(tenant.id, createdOrder, contact).catch(
            () => {},
          );
        } catch (_) {}

        emitToTenant(tenant.id, "new_order", {
          order: createdOrder,
          conversationId: result.conversation.id,
          contactName: contact.name,
          contactPhone: contact.phone,
        });

        await flowEngine.triggerOrderFlow(
          result.conversation,
          contact,
          createdOrder,
        );
      } catch (orderErr) {
        console.error(
          "? Failed to create order or trigger order flow:",
          orderErr,
        );
      }
    }

    console.log(`? Message processed: type=${type}, contact=${contact.name}`);
  }
};

// -------------------------------------------------------------
// DOWNLOAD WHATSAPP MEDIA
// Step 1: Get download URL from media ID
// Step 2: Download file with auth header
// Step 3: Save to tenant-isolated folder
// Step 4: Return permanent public URL
// -------------------------------------------------------------
const downloadWhatsAppMedia = async ({
  mediaId,
  mimeType,
  fileName,
  tenantId,
  contactId,
  accessToken,
}) => {
  // -- Step 1: Get temporary download URL ------------------
  const metaRes = await fetch(`https://graph.facebook.com/v23.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!metaRes.ok) {
    const err = await metaRes.json();
    throw new Error(`Meta media URL fetch failed: ${err.error?.message}`);
  }

  const metaData = await metaRes.json();
  const downloadUrl = metaData.url;

  if (!downloadUrl) {
    throw new Error("No download URL returned from Meta API");
  }

  // -- Step 2: Build save path ------------------------------
  const saveDir = path.join(
    process.cwd(),
    "uploads",
    "tenants",
    tenantId,
    "contacts",
    contactId,
    "inbound",
  );

  fs.mkdirSync(saveDir, { recursive: true });

  // -- Step 3: Build filename -------------------------------
  const ext = getExtFromMime(mimeType);
  const baseName = fileName
    ? path
        .basename(fileName, path.extname(fileName))
        .replace(/\s+/g, "_")
        .replace(/[^a-zA-Z0-9_-]/g, "")
        .substring(0, 50)
    : `media_${mediaId}`;

  const uniqueFileName = `${Date.now()}_${baseName}${ext}`;
  const localPath = path.join(saveDir, uniqueFileName);

  // -- Step 4: Download file --------------------------------
  await new Promise((resolve, reject) => {
    const urlObj = new URL(downloadUrl);
    const protocol = urlObj.protocol === "https:" ? https : http;

    const options = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    };

    const fileStream = fs.createWriteStream(localPath);

    const request = protocol.request(options, (response) => {
      if (response.statusCode !== 200) {
        fileStream.close();
        if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
        return reject(
          new Error(`Download failed with status: ${response.statusCode}`),
        );
      }

      response.pipe(fileStream);

      fileStream.on("finish", () => {
        fileStream.close();
        resolve();
      });

      fileStream.on("error", (err) => {
        if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
        reject(err);
      });
    });

    request.on("error", (err) => {
      if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
      reject(err);
    });

    request.setTimeout(30000, () => {
      request.destroy();
      if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
      reject(new Error(`Media download timed out: ${mediaId}`));
    });

    request.end();
  });

  // -- Step 5: Get file size --------------------------------
  const stats = fs.statSync(localPath);
  const fileSize = stats.size;

  // -- Step 6: Build permanent public URL ------------------
  const relativePath = path
    .join(
      "uploads",
      "tenants",
      tenantId,
      "contacts",
      contactId,
      "inbound",
      uniqueFileName,
    )
    .replace(/\\/g, "/");

  const publicUrl =
    process.env.BASE_URL &&
    process.env.BASE_URL.startsWith("http") &&
    !process.env.BASE_URL.includes("localhost")
      ? `${process.env.BASE_URL.replace(/\/+$/, "")}/${relativePath}`
      : relativePath;

  console.log(`? Media saved: ${localPath} (${fileSize} bytes)`);

  return {
    publicUrl,
    fileName: uniqueFileName,
    localPath,
    fileSize,
  };
};

// -------------------------------------------------------------
// MIME TYPE ? FILE EXTENSION
// -------------------------------------------------------------
const MIME_TO_EXT = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "video/mp4": ".mp4",
  "video/3gpp": ".3gp",
  "audio/mpeg": ".mp3",
  "audio/ogg": ".ogg",
  "audio/ogg; codecs=opus": ".ogg",
  "audio/m4a": ".m4a",
  "audio/amr": ".amr",
  "audio/mp4": ".mp4",
  "audio/webm": ".webm",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "text/plain": ".txt",
  "image/webp; codecs=vp8": ".webp",
};

const getExtFromMime = (mimeType) => {
  if (!mimeType) return ".bin";
  const baseMime = mimeType.split(";")[0].trim().toLowerCase();
  return MIME_TO_EXT[mimeType] || MIME_TO_EXT[baseMime] || ".bin";
};

// -------------------------------------------------------------
// WORKER STARTUP (unchanged)
// -------------------------------------------------------------
export const startWebhookWorker = () => {
  const worker = new Worker(QUEUE_NAME_WEBHOOK, processWebhookJob, {
    connection: redisConnection,
    concurrency: 10,
  });

  worker.on("completed", (job) => {
    console.log(`? Webhook Job ${job.id} processed successfully`);
  });

  worker.on("failed", async (job, err) => {
    console.error(`? Webhook Job ${job?.id} failed:`, err.message);

    if (job && job.attemptsMade >= job.opts.attempts) {
      try {
        await dlqQueue.add(
          "failed-webhook",
          {
            originalJobId: job.id,
            originalJobName: job.name,
            originalData: job.data,
            failedAt: new Date().toISOString(),
            attempts: job.attemptsMade,
            errorMessage: err.message,
            errorStack: err.stack,
            errorName: err.name,
            originalQueue: QUEUE_NAME_WEBHOOK,
            processingTime: job.processedOn
              ? Date.now() - job.processedOn
              : null,
          },
          { jobId: `dlq_${job.id}_${Date.now()}` },
        );

        console.warn(
          `?? [DLQ] Job ${job.id} moved to DLQ after ${job.attemptsMade} attempts`,
        );
      } catch (dlqError) {
        console.error(`?? [DLQ] Failed to push to DLQ:`, dlqError.message);
      }
    }
  });

  console.log("?? Webhook worker started with DLQ support");
  return worker;
};

// backend/src/modules/webhook/woocommerce/woocommerce.webhook.shared.js (do not remove this comment)
import crypto from "node:crypto";
import prisma from "../../../config/prisma.js";
import { evaluateAccess } from "../../../lib/access/evaluateAccess.js";

// One answer for: no such tenant, connection not set up, wrong or missing signature.
// A caller who cannot sign the request learns nothing about which tenants exist.
export const WOO_REJECTED_MESSAGE = "Invalid webhook request";

export const rejectWooRequest = (res) =>
  res.status(401).json({ success: false, message: WOO_REJECTED_MESSAGE });

// Used when the tenant has no connection, so an unknown tenant still pays for one
// signature check and takes about as long as a bad signature. It never grants access.
export const WOO_DUMMY_SECRET = crypto.randomBytes(32).toString("hex");

// Only a fully operational tenant may use these events (they send WhatsApp messages).
export const isTenantOperationalForWoo = async (tenantId) => {
  const row = await prisma.tenant.findUnique({
    where: { id: tenantId },
    include: { subscription: true },
  });
  if (!row || row.deletedAt) return false;
  const access = evaluateAccess(
    { ...row, mustChangePassword: false },
    row.subscription ?? null,
    new Date(),
  );
  return access.canUseApp === true;
};
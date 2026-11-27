// backend/src/lib/billing.js (do not remove this comment)
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";

const DEFAULT_GST_SETTINGS = Object.freeze({
  gstEnabled: true,
  gstPercent: 18.0,
  gstType: "CGST_SGST",
  pricingType: "EXCLUSIVE", // EXCLUSIVE = GST added on top, INCLUSIVE = GST inside base
  companyGstNumber: "27AABCU9603R1ZM",
  companyName: "SudoReply Technologies Pvt Ltd",
  companyEmail: "support@sudoreply.com",
  companyAddress: "Mumbai, Maharashtra, India",
  sacCode: "998314",
  currency: "INR",
});

/**
 * Loads current GST and Company configuration from PlatformSettings.
 */
export async function getGSTConfig(db = prisma) {
  try {
    const settings = await db.platformSettings.findFirst({
      orderBy: { updatedAt: "desc" },
    });

    if (!settings) return { ...DEFAULT_GST_SETTINGS };

    return {
      gstEnabled: Boolean(settings.gstEnabled ?? true),
      gstPercent: Number(settings.gstPercent ?? 18.0),
      gstType: settings.gstType || "CGST_SGST",
      pricingType: settings.pricingType || "EXCLUSIVE",
      companyGstNumber:
        settings.companyGstNumber || DEFAULT_GST_SETTINGS.companyGstNumber,
      companyName: settings.companyName || DEFAULT_GST_SETTINGS.companyName,
      companyEmail: settings.companyEmail || DEFAULT_GST_SETTINGS.companyEmail,
      companyAddress:
        settings.companyAddress || DEFAULT_GST_SETTINGS.companyAddress,
      sacCode: settings.sacCode || DEFAULT_GST_SETTINGS.sacCode,
      currency: "INR",
    };
  } catch (err) {
    logger.warn("Failed to load platform GST settings, using defaults", {
      error: err?.message,
    });
    return { ...DEFAULT_GST_SETTINGS };
  }
}

/**
 * Computes baseAmount, gstAmount, and totalAmount in integer PAISE.
 *
 * @param {number} amountPaise Integer paise
 * @param {object} config Resolved GST settings
 * @returns {{
 *   baseAmount: number,
 *   gstAmount: number,
 *   totalAmount: number,
 *   gstPercent: number,
 *   gstType: string,
 *   pricingType: string,
 *   gstEnabled: boolean,
 *   currency: string
 * }}
 */
export function computeTaxPaise(amountPaise, config = DEFAULT_GST_SETTINGS) {
  const safeAmount = Math.max(0, Math.round(Number(amountPaise || 0)));
  const gstEnabled = Boolean(config.gstEnabled);
  const gstPercent = gstEnabled
    ? Math.max(0, Number(config.gstPercent ?? 18))
    : 0;
  const pricingType = config.pricingType || "EXCLUSIVE";

  if (!gstEnabled || gstPercent <= 0 || safeAmount === 0) {
    return {
      baseAmount: safeAmount,
      gstAmount: 0,
      totalAmount: safeAmount,
      gstPercent: 0,
      gstType: config.gstType || "CGST_SGST",
      pricingType,
      gstEnabled: false,
      currency: config.currency || "INR",
    };
  }

  let baseAmount = 0;
  let gstAmount = 0;
  let totalAmount = 0;

  if (pricingType === "INCLUSIVE") {
    // Total is fixed; reverse calculate base and tax
    // base = total / (1 + rate/100)
    totalAmount = safeAmount;
    baseAmount = Math.round(totalAmount / (1 + gstPercent / 100));
    gstAmount = totalAmount - baseAmount;
  } else {
    // EXCLUSIVE: base is fixed; tax added on top
    baseAmount = safeAmount;
    gstAmount = Math.round((baseAmount * gstPercent) / 100);
    totalAmount = baseAmount + gstAmount;
  }

  return {
    baseAmount,
    gstAmount,
    totalAmount,
    gstPercent,
    gstType: config.gstType || "CGST_SGST",
    pricingType,
    gstEnabled: true,
    currency: config.currency || "INR",
  };
}

/**
 * Legacy/rupee-aware wrapper for calculateGST.
 * Accepts rupees or paise (if already large) and returns decimal rupees format.
 */
export async function calculateGST(amountInRupees, db = prisma) {
  const config = await getGSTConfig(db);
  const amountPaise = Math.round(Number(amountInRupees || 0) * 100);
  const tax = computeTaxPaise(amountPaise, config);

  return {
    baseAmount: tax.baseAmount / 100,
    gstAmount: tax.gstAmount / 100,
    taxAmount: tax.gstAmount / 100,
    totalAmount: tax.totalAmount / 100,
    gstPercent: tax.gstPercent,
    taxRate: tax.gstPercent,
    gstType: tax.gstType,
    pricingType: tax.pricingType,
    gstRegistered: tax.gstEnabled,
    taxLabel: tax.gstType === "IGST" ? "IGST" : "GST",
    currency: tax.currency,
    companyGstNumber: config.companyGstNumber,
    companyName: config.companyName,
    companyEmail: config.companyEmail,
    companyAddress: config.companyAddress,
    sacCode: config.sacCode,
  };
}

export function toPaise(rupees) {
  return Math.round(Number(rupees || 0) * 100);
}

export function toRupees(paise) {
  return Number((Number(paise || 0) / 100).toFixed(2));
}

export function formatPaise(paise, currency = "INR") {
  const rupees = toRupees(paise);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

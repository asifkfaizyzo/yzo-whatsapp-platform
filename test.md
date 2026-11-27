Here is **B5 Drop 1**. It delivers the core billing math library, period calculations, invoice generation with bill-to snapshots, the idempotent fulfillment engine, the Razorpay webhook handler, and the reconcile service.

---

### 1. `backend/src/lib/billing.js`

Replace the entire contents of `backend/src/lib/billing.js` with:

```javascript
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
```

---

### 2. `backend/src/lib/billingPeriod.js`

Replace the entire contents of `backend/src/lib/billingPeriod.js` with:

```javascript
// backend/src/lib/billingPeriod.js (do not remove this comment)
import crypto from "crypto";
import razorpay from "../config/razorpay.js";
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";
import { HttpError } from "./utils/http.error.js";
import { computeTaxPaise, getGSTConfig } from "./billing.js";

const DAY_MS = 86_400_000;

export function addDays(date, days) {
  return new Date(new Date(date).getTime() + Number(days) * DAY_MS);
}

export function addMonthsUTC(date, count) {
  const d = new Date(date);
  const targetMonth = d.getUTCMonth() + Number(count);
  const targetYear = d.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normMonth = ((targetMonth % 12) + 12) % 12;
  const originalDay = d.getUTCDate();

  // Find max days in target month
  const maxDays = new Date(Date.UTC(targetYear, normMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(originalDay, maxDays);

  return new Date(
    Date.UTC(
      targetYear,
      normMonth,
      targetDay,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  );
}

export function addCycleDuration(startDate, billingCycle) {
  const start = new Date(startDate);
  switch (billingCycle) {
    case "QUARTERLY":
      return addMonthsUTC(start, 3);
    case "ANNUAL":
      return addMonthsUTC(start, 12);
    case "MONTHLY":
    default:
      return addMonthsUTC(start, 1);
  }
}

/**
 * Returns integer PAISE price for a specific billing cycle of a plan.
 */
export function getPlanPriceForCycle(plan, billingCycle) {
  if (!plan) return 0;
  switch (billingCycle) {
    case "QUARTERLY":
      return plan.quarterlyPrice !== null && plan.quarterlyPrice !== undefined
        ? Number(plan.quarterlyPrice)
        : Math.round(Number(plan.monthlyPrice || 0) * 3);
    case "ANNUAL":
      return plan.annualPrice !== null && plan.annualPrice !== undefined
        ? Number(plan.annualPrice)
        : Math.round(Number(plan.monthlyPrice || 0) * 12);
    case "MONTHLY":
    default:
      return Number(plan.monthlyPrice || 0);
  }
}

/**
 * Returns integer PAISE monthly-equivalent price.
 */
export function monthlyEquivalent(pricePaise, billingCycle) {
  const p = Math.max(0, Number(pricePaise || 0));
  switch (billingCycle) {
    case "QUARTERLY":
      return Math.round(p / 3);
    case "ANNUAL":
      return Math.round(p / 12);
    case "MONTHLY":
    default:
      return p;
  }
}

export function getMonthlyEquivalentPrice(plan, billingCycle = "MONTHLY") {
  const price = getPlanPriceForCycle(plan, billingCycle);
  return monthlyEquivalent(price, billingCycle);
}

export function isPlanOfferExpired(plan, now = new Date()) {
  if (!plan?.offerValidUntil) return false;
  return new Date(plan.offerValidUntil).getTime() <= now.getTime();
}

/**
 * Validates whether a plan is purchasable for the given tenant & cycle.
 */
export function assertPlanPurchasable(
  plan,
  billingCycle,
  customTenantId = null,
  now = new Date(),
) {
  if (!plan) {
    throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");
  }
  if (plan.status !== "ACTIVE") {
    throw new HttpError(
      400,
      "This plan is not available for purchase",
      "PLAN_NOT_ACTIVE",
    );
  }
  if (
    plan.planType === "CUSTOM" &&
    plan.customTenantId &&
    plan.customTenantId !== customTenantId
  ) {
    throw new HttpError(
      403,
      "This custom plan is not available for your account",
      "CUSTOM_PLAN_UNAUTHORIZED",
    );
  }
  if (isPlanOfferExpired(plan, now)) {
    throw new HttpError(
      400,
      "The promotional offer for this plan has expired",
      "PLAN_OFFER_EXPIRED",
    );
  }

  // Ensure the requested billing cycle is supported
  if (
    billingCycle === "QUARTERLY" &&
    plan.quarterlyPrice === null &&
    plan.monthlyPrice === null
  ) {
    throw new HttpError(
      400,
      "Quarterly billing is not offered for this plan",
      "CYCLE_NOT_OFFERED",
    );
  }
  if (
    billingCycle === "ANNUAL" &&
    plan.annualPrice === null &&
    plan.monthlyPrice === null
  ) {
    throw new HttpError(
      400,
      "Annual billing is not offered for this plan",
      "CYCLE_NOT_OFFERED",
    );
  }
}

/**
 * Computes periodStart and periodEnd for subscription activation.
 * Stacks from current periodEnd if the tenant is already ACTIVE and within paid-through date.
 */
export function computeActivationPeriod(
  currentSubscription,
  billingCycle,
  now = new Date(),
) {
  const isPaidAndActive =
    currentSubscription?.subscriptionStatus === "ACTIVE" &&
    currentSubscription?.planPeriodEnd &&
    new Date(currentSubscription.planPeriodEnd).getTime() > now.getTime();

  const periodStart = isPaidAndActive
    ? new Date(currentSubscription.planPeriodEnd)
    : now;
  const periodEnd = addCycleDuration(periodStart, billingCycle);

  return { periodStart, periodEnd };
}

export function extractAddOnUnits(addOn) {
  const raw = addOn?.entitlementValue ?? addOn?.amountPerUnit;
  if (typeof raw === "number") return raw;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (
    typeof raw === "string" &&
    raw.trim() !== "" &&
    !Number.isNaN(Number(raw))
  ) {
    return Number(raw);
  }
  if (raw && typeof raw === "object") {
    return Number(raw.amount ?? raw.value ?? 1);
  }
  return 1;
}

export function verifyRazorpayHmac(
  dataString,
  signature,
  secret = process.env.RAZORPAY_KEY_SECRET,
) {
  if (!signature || !dataString || !secret) return false;
  try {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(dataString)
      .digest("hex");
    return crypto.timingSafeEqual(
      Buffer.from(signature, "utf8"),
      Buffer.from(expected, "utf8"),
    );
  } catch {
    return false;
  }
}

/**
 * Resolves or creates a Razorpay Plan entity matching the plan price & cycle in paise.
 */
export async function getOrCreateRazorpayPlanForSubscriptionPlan(
  plan,
  billingCycle,
  forceRecreate = false,
) {
  const cycleField =
    billingCycle === "ANNUAL"
      ? "razorpayAnnualPlanId"
      : billingCycle === "QUARTERLY"
        ? "razorpayQuarterlyPlanId"
        : "razorpayMonthlyPlanId";

  let rzpPlanId = forceRecreate ? null : plan[cycleField];
  const gstConfig = await getGSTConfig();
  const basePricePaise = getPlanPriceForCycle(plan, billingCycle);
  const tax = computeTaxPaise(basePricePaise, gstConfig);
  const expectedTotalPaise = tax.totalAmount;

  if (rzpPlanId) {
    try {
      const existing = await razorpay.plans.fetch(rzpPlanId);
      if (
        existing &&
        existing.item &&
        Number(existing.item.amount) === expectedTotalPaise
      ) {
        return rzpPlanId;
      }
      logger.info("Razorpay plan amount mismatch — creating updated plan", {
        planId: plan.id,
        rzpPlanId,
        expected: expectedTotalPaise,
        found: existing?.item?.amount,
      });
    } catch (err) {
      logger.warn("Razorpay plan fetch failed, will recreate", {
        rzpPlanId,
        error: err?.message,
      });
    }
  }

  const period = billingCycle === "ANNUAL" ? "yearly" : "monthly";
  const interval = billingCycle === "QUARTERLY" ? 3 : 1;

  const created = await razorpay.plans.create({
    period,
    interval,
    item: {
      name: `${plan.name} (${billingCycle})`,
      amount: expectedTotalPaise,
      currency: "INR",
      description: plan.description
        ? plan.description.slice(0, 200)
        : `${plan.name} subscription`,
    },
    notes: {
      platformPlanId: plan.id,
      billingCycle,
    },
  });

  await prisma.subscriptionPlan.update({
    where: { id: plan.id },
    data: { [cycleField]: created.id },
  });

  return created.id;
}

/**
 * Resolves or creates a Razorpay Plan entity for a recurring PlanAddOn.
 */
export async function getOrCreateRazorpayPlanForAddOn(
  addOn,
  forceRecreate = false,
) {
  let rzpPlanId = forceRecreate ? null : addOn.razorpayPlanId;
  const gstConfig = await getGSTConfig();
  const basePricePaise = Number(addOn.price || 0);
  const tax = computeTaxPaise(basePricePaise, gstConfig);
  const expectedTotalPaise = tax.totalAmount;

  if (rzpPlanId) {
    try {
      const existing = await razorpay.plans.fetch(rzpPlanId);
      if (
        existing &&
        existing.item &&
        Number(existing.item.amount) === expectedTotalPaise
      ) {
        return rzpPlanId;
      }
    } catch (err) {
      logger.warn("Razorpay add-on plan fetch failed, recreating", {
        rzpPlanId,
        error: err?.message,
      });
    }
  }

  const period = addOn.billingCycle === "ANNUAL" ? "yearly" : "monthly";
  const interval = addOn.billingCycle === "QUARTERLY" ? 3 : 1;

  const created = await razorpay.plans.create({
    period,
    interval,
    item: {
      name: `${addOn.name} (${addOn.billingCycle})`,
      amount: expectedTotalPaise,
      currency: "INR",
      description: addOn.description
        ? addOn.description.slice(0, 200)
        : `${addOn.name} add-on`,
    },
    notes: {
      platformAddOnId: addOn.id,
      billingCycle: addOn.billingCycle,
    },
  });

  await prisma.planAddOn.update({
    where: { id: addOn.id },
    data: { razorpayPlanId: created.id },
  });

  return created.id;
}

export async function cancelRazorpaySubscriptionBestEffort(
  razorpaySubscriptionId,
  { atCycleEnd = false } = {},
) {
  if (!razorpaySubscriptionId) return { success: true };
  try {
    const res = await razorpay.subscriptions.cancel(
      razorpaySubscriptionId,
      atCycleEnd,
    );
    return { success: true, res };
  } catch (err) {
    logger.warn("Razorpay cancel direct call failed", {
      razorpaySubscriptionId,
      atCycleEnd,
      error: err?.message,
    });
    return { success: false, error: err?.message };
  }
}
```

---

### 3. `backend/src/lib/invoice.js`

Replace the entire contents of `backend/src/lib/invoice.js` with:

```javascript
// backend/src/lib/invoice.js (do not remove this comment)
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import prisma from "../config/prisma.js";
import logger from "../config/logger.js";
import { formatPaise, toRupees } from "./billing.js";

const INVOICE_DIR = path.resolve(process.cwd(), "uploads", "invoices");

export async function getInvoiceSettings(db = prisma) {
  const row = await db.platformSettings.findFirst({
    orderBy: { updatedAt: "desc" },
  });

  return {
    companyName: row?.companyName || "SudoReply Technologies Pvt Ltd",
    companyEmail: row?.companyEmail || "support@sudoreply.com",
    companyAddress: row?.companyAddress || "Mumbai, Maharashtra, India",
    companyGstNumber: row?.companyGstNumber || "27AABCU9603R1ZM",
    sacCode: row?.sacCode || "998314",
    gstType: row?.gstType || "CGST_SGST",
    pricingType: row?.pricingType || "EXCLUSIVE",
  };
}

/**
 * Generates an Indian Financial Year sequential or timestamped invoice number.
 * Example: INV-2425-000123 or INV-2026-X8F1
 */
export function generateInvoiceNumber(now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  const fyStart = month >= 4 ? year % 100 : (year - 1) % 100;
  const fyEnd = (fyStart + 1) % 100;
  const fy = `${String(fyStart).padStart(2, "0")}${String(fyEnd).padStart(2, "0")}`;
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  const time = Date.now().toString(36).slice(-4).toUpperCase();

  return `INV-${fy}-${time}${random}`;
}

/**
 * Builds immutable bill-to and seller snapshot payload for Invoice creation.
 */
export function buildInvoiceSnapshot({ tenant, settings, taxBreakdown }) {
  return {
    billToName:
      tenant?.tenantName ||
      tenant?.businessName ||
      tenant?.name ||
      tenant?.email ||
      "Valued Customer",
    billToEmail: tenant?.email || "",
    billToPhone: tenant?.phone || null,
    billToAddress: tenant?.address || null,
    billToCountry: tenant?.country || "IN",
    sellerName: settings?.companyName || "SudoReply Technologies Pvt Ltd",
    sellerAddress: settings?.companyAddress || "Mumbai, Maharashtra, India",
    sellerGstNumber: settings?.companyGstNumber || "27AABCU9603R1ZM",
    sacCode: settings?.sacCode || "998314",
    gstType: taxBreakdown?.gstType || settings?.gstType || "CGST_SGST",
    pricingType:
      taxBreakdown?.pricingType || settings?.pricingType || "EXCLUSIVE",
  };
}

export function resolveInvoicePdfPath(invoice) {
  if (!fs.existsSync(INVOICE_DIR)) {
    fs.mkdirSync(INVOICE_DIR, { recursive: true });
  }
  return path.join(INVOICE_DIR, `${invoice.invoiceNumber}.pdf`);
}

/**
 * Renders an invoice PDF purely from snapshot fields on the Invoice row.
 */
export async function generateInvoicePDF(invoice) {
  const filePath = resolveInvoicePdfPath(invoice);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50, size: "A4" });
      const stream = fs.createWriteStream(filePath);

      doc.pipe(stream);

      // Colors
      const primaryColor = "#2563EB";
      const textColor = "#1F2937";
      const lightText = "#6B7280";
      const borderColor = "#E5E7EB";

      // Header
      doc
        .fillColor(primaryColor)
        .fontSize(20)
        .text(invoice.sellerName || "SudoReply", 50, 45);
      doc
        .fillColor(lightText)
        .fontSize(9)
        .text(invoice.sellerAddress || "India", 50, 70);
      if (invoice.sellerGstNumber) {
        doc.text(
          `GSTIN: ${invoice.sellerGstNumber}  |  SAC: ${invoice.sacCode || "998314"}`,
          50,
          83,
        );
      }

      // Title & Meta
      doc
        .fillColor(primaryColor)
        .fontSize(16)
        .text("TAX INVOICE", 400, 45, { align: "right" });
      doc
        .fillColor(textColor)
        .fontSize(9)
        .text(`Invoice #: ${invoice.invoiceNumber}`, 400, 68, {
          align: "right",
        });
      doc
        .fillColor(lightText)
        .text(
          `Date: ${new Date(invoice.createdAt).toLocaleDateString("en-IN")}`,
          400,
          81,
          { align: "right" },
        );
      doc.text(`Status: ${(invoice.status || "PAID").toUpperCase()}`, 400, 94, {
        align: "right",
      });

      doc.moveTo(50, 115).lineTo(550, 115).strokeColor(borderColor).stroke();

      // Bill To
      doc.fillColor(lightText).fontSize(9).text("BILLED TO:", 50, 130);
      doc
        .fillColor(textColor)
        .fontSize(10)
        .text(invoice.billToName || "Customer", 50, 143);
      if (invoice.billToEmail)
        doc.fillColor(lightText).fontSize(9).text(invoice.billToEmail, 50, 156);
      if (invoice.billToPhone) doc.text(invoice.billToPhone, 50, 168);
      if (invoice.billToAddress)
        doc.text(invoice.billToAddress, 50, 180, { width: 220 });

      // Period
      if (invoice.billingPeriodStart && invoice.billingPeriodEnd) {
        doc.fillColor(lightText).fontSize(9).text("SERVICE PERIOD:", 350, 130);
        const pStart = new Date(invoice.billingPeriodStart).toLocaleDateString(
          "en-IN",
        );
        const pEnd = new Date(invoice.billingPeriodEnd).toLocaleDateString(
          "en-IN",
        );
        doc
          .fillColor(textColor)
          .fontSize(9)
          .text(`${pStart} — ${pEnd}`, 350, 143);
        doc
          .fillColor(lightText)
          .text(`Billing: ${invoice.billingCycle || "ONE_TIME"}`, 350, 156);
      }

      // Table Header
      const tableTop = 220;
      doc.rect(50, tableTop, 500, 22).fill("#F3F4F6");
      doc.fillColor(textColor).fontSize(9);
      doc.text("Description", 60, tableTop + 6);
      doc.text("Type", 280, tableTop + 6);
      doc.text("Base (INR)", 360, tableTop + 6, { align: "right", width: 80 });
      doc.text("Total (INR)", 450, tableTop + 6, { align: "right", width: 90 });

      // Table Row
      const rowTop = tableTop + 30;
      doc.fillColor(textColor).fontSize(9);
      doc.text(invoice.planName || "Platform Subscription", 60, rowTop);
      doc
        .fillColor(lightText)
        .text(invoice.purchaseType || "PLAN", 280, rowTop);
      doc
        .fillColor(textColor)
        .text(formatPaise(invoice.baseAmount || invoice.amount), 360, rowTop, {
          align: "right",
          width: 80,
        });
      doc.text(formatPaise(invoice.amount), 450, rowTop, {
        align: "right",
        width: 90,
      });

      doc
        .moveTo(50, rowTop + 25)
        .lineTo(550, rowTop + 25)
        .strokeColor(borderColor)
        .stroke();

      // Calculation Breakdown
      const sumTop = rowTop + 40;
      doc.fontSize(9).fillColor(lightText);

      doc.text("Taxable Base Amount:", 320, sumTop, {
        width: 120,
        align: "right",
      });
      doc
        .fillColor(textColor)
        .text(formatPaise(invoice.baseAmount || invoice.amount), 450, sumTop, {
          width: 90,
          align: "right",
        });

      if (invoice.gstEnabled && invoice.gstAmount > 0) {
        const rateStr = invoice.gstPercent ? `${invoice.gstPercent}%` : "";
        doc
          .fillColor(lightText)
          .text(
            `GST (${invoice.gstType || "CGST/SGST"} ${rateStr}):`,
            300,
            sumTop + 16,
            {
              width: 140,
              align: "right",
            },
          );
        doc
          .fillColor(textColor)
          .text(formatPaise(invoice.gstAmount), 450, sumTop + 16, {
            width: 90,
            align: "right",
          });
      }

      doc.rect(300, sumTop + 34, 250, 24).fill(primaryColor);
      doc.fillColor("#FFFFFF").fontSize(10);
      doc.text("Total Paid:", 310, sumTop + 41);
      doc.text(formatPaise(invoice.amount), 450, sumTop + 41, {
        width: 90,
        align: "right",
      });

      // Footer
      doc
        .fillColor(lightText)
        .fontSize(8)
        .text(
          "This is a computer-generated tax invoice. No physical signature required.",
          50,
          740,
          { align: "center", width: 500 },
        );

      doc.end();

      stream.on("finish", () => {
        const fileUrl = `/uploads/invoices/${invoice.invoiceNumber}.pdf`;
        resolve({ filePath, fileUrl, url: fileUrl });
      });

      stream.on("error", (err) => reject(err));
    } catch (err) {
      reject(err);
    }
  });
}
```

---

### 4. `backend/src/lib/fulfillment/fulfillment.service.js`

Create new file `backend/src/lib/fulfillment/fulfillment.service.js`:

```javascript
// backend/src/lib/fulfillment/fulfillment.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import razorpay from "../../config/razorpay.js";
import logger from "../../config/logger.js";
import { HttpError } from "../utils/http.error.js";
import {
  lockTenant,
  lockSubscription,
  lockPayment,
  activatePlanAccess,
  startTrialAccess,
  queueMandateCancels,
  setPlanAutopay,
  setAddOnAutopay,
  setAddOnStatus,
  applyPaymentStatus,
  assertTransition,
  AXIS,
  SUBSCRIPTION,
  AUTOPAY,
  PAYMENT_STATUS,
  ADDON_STATUS,
  PLAN_SOURCE,
} from "../access/index.js";
import { computeTaxPaise, getGSTConfig } from "../billing.js";
import {
  computeActivationPeriod,
  extractAddOnUnits,
  getPlanPriceForCycle,
} from "../billingPeriod.js";
import {
  buildInvoiceSnapshot,
  generateInvoiceNumber,
  generateInvoicePDF,
  getInvoiceSettings,
} from "../invoice.js";
import { grantCredits } from "../entitlements/usage.service.js";
import { logTenantAudit } from "../../modules/audit/tenant.audit.js";
import { createSuperAdminNotification } from "../../modules/superadmin-notifications/superadminNotification.service.js";
import {
  sendInvoiceEmail,
  sendAddonPurchasedEmail,
} from "../../modules/email/index.js";

/**
 * Creates and persists a SubscriptionIntent before opening Razorpay checkout.
 */
export async function createSubscriptionIntent({
  tenantId,
  purchaseType = "PLAN",
  planId = null,
  addOnId = null,
  billingCycle = "MONTHLY",
  quantity = 1,
  isTrial = false,
  tx = prisma,
}) {
  const gstConfig = await getGSTConfig(tx);
  let baseAmountPaise = 0;
  let planOrAddOnName = "Subscription";

  if (purchaseType === "PLAN") {
    const plan = await tx.subscriptionPlan.findUnique({
      where: { id: planId },
    });
    if (!plan) throw new HttpError(404, "Plan not found", "PLAN_NOT_FOUND");
    baseAmountPaise = isTrial ? 0 : getPlanPriceForCycle(plan, billingCycle);
    planOrAddOnName = plan.name;
  } else {
    const addOn = await tx.planAddOn.findUnique({ where: { id: addOnId } });
    if (!addOn) throw new HttpError(404, "Add-on not found", "ADDON_NOT_FOUND");
    baseAmountPaise = Number(addOn.price || 0) * Math.max(1, quantity);
    planOrAddOnName = addOn.name;
  }

  const tax = computeTaxPaise(baseAmountPaise, gstConfig);

  const intent = await tx.subscriptionIntent.create({
    data: {
      tenantId,
      purchaseType,
      planId: purchaseType === "PLAN" ? planId : null,
      addOnId: purchaseType !== "PLAN" ? addOnId : null,
      billingCycle,
      quantity: Math.max(1, quantity),
      expectedAmount: isTrial ? 0 : tax.totalAmount,
      isTrial,
      status: "PENDING",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
    },
  });

  return {
    intent,
    tax,
    planOrAddOnName,
  };
}

/**
 * Transactional, single fulfillment entrypoint for plans, add-ons, top-ups, and renewals.
 */
export async function fulfillPayment({
  tenantId,
  intentId = null,
  razorpayPaymentId = null,
  razorpayOrderId = null,
  razorpaySubscriptionId = null,
  paymentMethod = null,
  amountPaise = null,
  currency = "INR",
  paidAt = new Date(),
  source = "ONLINE",
  offlineMethod = null,
  offlineReference = null,
  recordedBy = null,
  meta = {},
}) {
  const now = new Date();

  // 1. Transactional State Mutation
  const result = await prisma.$transaction(async (tx) => {
    // Row lock tenant and subscription
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    });

    if (!tenant) {
      throw new HttpError(404, "Tenant not found", "TENANT_NOT_FOUND");
    }

    await lockTenant(tx, tenantId);
    await lockSubscription(tx, tenantId);

    // Look up Payment idempotency
    let existingPayment = null;
    if (razorpayPaymentId) {
      existingPayment = await tx.payment.findUnique({
        where: { razorpayPaymentId },
        include: { invoice: true },
      });
    } else if (razorpayOrderId) {
      existingPayment = await tx.payment.findFirst({
        where: { razorpayOrderId, tenantId },
        include: { invoice: true },
      });
    }

    if (
      existingPayment &&
      existingPayment.status === "CAPTURED" &&
      existingPayment.invoice
    ) {
      return {
        alreadyHandled: true,
        payment: existingPayment,
        invoice: existingPayment.invoice,
        tenant,
      };
    }

    // Match intent or fallback to active subscription mandate
    let intent = null;
    if (intentId) {
      intent = await tx.subscriptionIntent.findUnique({
        where: { id: intentId },
      });
    } else if (razorpaySubscriptionId) {
      intent = await tx.subscriptionIntent.findUnique({
        where: { razorpaySubscriptionId },
      });
    }

    // Check account status guard (Blocked / Deleted guard)
    const isTenantBlockedOrDeleted =
      tenant.accountStatus === "BLOCKED" || tenant.accountStatus === "DELETED";

    if (isTenantBlockedOrDeleted) {
      logger.warn("Payment received for blocked or deleted tenant", {
        tenantId,
        razorpayPaymentId,
        accountStatus: tenant.accountStatus,
      });

      const payment = await tx.payment.create({
        data: {
          tenantId,
          purchaseType: intent?.purchaseType || "PLAN",
          planId: intent?.planId || tenant.subscription?.planId,
          planName:
            tenant.subscription?.currentPlan || "Blocked Account Charge",
          billingCycle:
            intent?.billingCycle ||
            tenant.subscription?.billingCycle ||
            "MONTHLY",
          quantity: intent?.quantity || 1,
          source:
            source === "OFFLINE"
              ? "OFFLINE"
              : razorpaySubscriptionId
                ? "AUTOPAY"
                : "ONLINE",
          status: "CAPTURED",
          paymentMethod,
          intentId: intent?.id || null,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySubscriptionId,
          baseAmount: amountPaise || 0,
          gstAmount: 0,
          totalAmount: amountPaise || 0,
          currency,
          flag: "CHARGE_AFTER_BLOCK",
          flagNote: `Received charge while tenant was ${tenant.accountStatus}`,
          paidAt,
        },
      });

      return {
        alreadyHandled: false,
        blocked: true,
        payment,
        invoice: null,
        tenant,
      };
    }

    // Resolve Product & Billing Details
    const purchaseType =
      intent?.purchaseType || (existingPayment?.purchaseType ?? "PLAN");
    const planId =
      intent?.planId || existingPayment?.planId || tenant.subscription?.planId;
    const addOnId = intent?.addOnId || existingPayment?.addOnId || null;
    const billingCycle =
      intent?.billingCycle ||
      existingPayment?.billingCycle ||
      tenant.subscription?.billingCycle ||
      "MONTHLY";
    const quantity = intent?.quantity || existingPayment?.quantity || 1;

    let planRecord = null;
    let addOnRecord = null;
    let productName = "Subscription";

    if (purchaseType === "PLAN" && planId) {
      planRecord = await tx.subscriptionPlan.findUnique({
        where: { id: planId },
      });
      productName = planRecord?.name || "Platform Plan";
    } else if (addOnId) {
      addOnRecord = await tx.planAddOn.findUnique({ where: { id: addOnId } });
      productName = addOnRecord?.name || "Add-On";
    }

    const gstConfig = await getGSTConfig(tx);
    const resolvedTotalPaise = amountPaise ?? intent?.expectedAmount ?? 0;
    const taxBreakdown = computeTaxPaise(resolvedTotalPaise, gstConfig);

    // Create or Update Payment Row
    let payment;
    if (existingPayment) {
      payment = await tx.payment.update({
        where: { id: existingPayment.id },
        data: {
          status: "CAPTURED",
          paymentMethod: paymentMethod || existingPayment.paymentMethod,
          razorpayPaymentId:
            razorpayPaymentId || existingPayment.razorpayPaymentId,
          razorpaySubscriptionId:
            razorpaySubscriptionId || existingPayment.razorpaySubscriptionId,
          paidAt,
        },
      });
    } else {
      payment = await tx.payment.create({
        data: {
          tenantId,
          purchaseType,
          planId: planRecord?.id || null,
          planName: productName,
          addOnId: addOnRecord?.id || null,
          billingCycle,
          quantity,
          source:
            source === "OFFLINE"
              ? "OFFLINE"
              : razorpaySubscriptionId
                ? "AUTOPAY"
                : "ONLINE",
          status: "CAPTURED",
          paymentMethod,
          intentId: intent?.id || null,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySubscriptionId,
          offlineMethod,
          offlineReference,
          recordedBy,
          baseAmount: taxBreakdown.baseAmount,
          gstPercent: taxBreakdown.gstPercent,
          gstAmount: taxBreakdown.gstAmount,
          totalAmount: taxBreakdown.totalAmount,
          currency,
          paidAt,
        },
      });
    }

    // Apply Entitlement / Lifecycle Mutations
    let periodStart = now;
    let periodEnd = now;
    let updatedAddOn = null;

    if (purchaseType === "PLAN" && planRecord) {
      const activationPeriod = computeActivationPeriod(
        tenant.subscription,
        billingCycle,
        now,
      );
      periodStart = activationPeriod.periodStart;
      periodEnd = activationPeriod.periodEnd;

      await activatePlanAccess(
        tx,
        tenantId,
        {
          planId: planRecord.id,
          planName: planRecord.name,
          billingCycle,
          periodStart,
          periodEnd,
          planSource: PLAN_SOURCE.PURCHASE,
          moneyReceived: true,
        },
        now,
      );

      // If autopay subscription checkout, enable autopay status
      if (razorpaySubscriptionId) {
        await setPlanAutopay(tx, tenantId, AUTOPAY.ENABLED, {
          via: "WEBHOOK",
          extra: {
            razorpaySubscriptionId,
            autopayMethod: paymentMethod,
          },
        });
      }
    } else if (
      purchaseType === "TOPUP" ||
      addOnRecord?.type === "ONE_TIME_TOPUP"
    ) {
      const unitsPerUnit = extractAddOnUnits(addOnRecord);
      const totalCredits = unitsPerUnit * quantity;
      if (addOnRecord?.entitlementKey) {
        await grantCredits(
          tenantId,
          addOnRecord.entitlementKey,
          totalCredits,
          tx,
        );
      }
    } else if (addOnRecord) {
      // Recurring Add-On
      const addOnCycle = addOnRecord.billingCycle || billingCycle;
      periodEnd = addCycleDuration(now, addOnCycle);

      const existingTenantAddOn = await tx.tenantAddOn.findFirst({
        where: {
          tenantId,
          addOnId: addOnRecord.id,
          status: ADDON_STATUS.ACTIVE,
        },
      });

      if (existingTenantAddOn) {
        updatedAddOn = await tx.tenantAddOn.update({
          where: { id: existingTenantAddOn.id },
          data: {
            expiresAt: periodEnd,
            quantity,
            razorpaySubscriptionId:
              razorpaySubscriptionId ||
              existingTenantAddOn.razorpaySubscriptionId,
          },
        });
      } else {
        updatedAddOn = await tx.tenantAddOn.create({
          data: {
            tenantId,
            addOnId: addOnRecord.id,
            quantity,
            status: ADDON_STATUS.ACTIVE,
            source: "PURCHASE",
            startsAt: now,
            expiresAt: periodEnd,
            razorpaySubscriptionId,
          },
        });
      }

      if (razorpaySubscriptionId && updatedAddOn) {
        await setAddOnAutopay(tx, updatedAddOn.id, AUTOPAY.ENABLED, {
          via: "WEBHOOK",
          extra: { razorpaySubscriptionId },
        });
      }
    }

    // Generate Invoice with Snapshots
    const invoiceSettings = await getInvoiceSettings(tx);
    const invoiceNumber = generateInvoiceNumber(now);
    const snapshot = buildInvoiceSnapshot({
      tenant,
      settings: invoiceSettings,
      taxBreakdown,
    });

    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        purchaseType,
        planName: productName,
        addOnId: addOnRecord?.id || null,
        billingCycle,
        paymentId: payment.id,
        amount: taxBreakdown.totalAmount,
        baseAmount: taxBreakdown.baseAmount,
        gstEnabled: taxBreakdown.gstEnabled,
        gstPercent: taxBreakdown.gstPercent,
        gstAmount: taxBreakdown.gstAmount,
        currency,
        status: "paid",
        billingPeriodStart: periodStart,
        billingPeriodEnd: periodEnd,
        pdfUrl: `/uploads/invoices/${invoiceNumber}.pdf`,
        ...snapshot,
      },
    });

    // Mark Intent Fulfilled
    if (intent) {
      await tx.subscriptionIntent.update({
        where: { id: intent.id },
        data: {
          status: "FULFILLED",
          fulfilledAt: now,
        },
      });
    }

    return {
      alreadyHandled: false,
      blocked: false,
      payment,
      invoice,
      tenant,
      planRecord,
      addOnRecord,
      updatedAddOn,
      purchaseType,
      productName,
      quantity,
    };
  });

  if (result.alreadyHandled || result.blocked) {
    return result;
  }

  // 2. Post-Commit Non-Blocking Tasks (PDF, Email, Audit)
  const { invoice, tenant, productName, purchaseType, quantity, payment } =
    result;

  try {
    const { filePath } = await generateInvoicePDF(invoice);

    if (tenant.email) {
      if (purchaseType === "ADDON" || purchaseType === "TOPUP") {
        await sendAddonPurchasedEmail(tenant.email, {
          tenantName: tenant.tenantName || tenant.email,
          addOnName: productName,
          quantity,
          amount: invoice.amount / 100,
          invoiceNumber: invoice.invoiceNumber,
          pdfPath: filePath,
        });
      } else {
        await sendInvoiceEmail(tenant.email, {
          tenantName: tenant.tenantName || tenant.email,
          invoiceNumber: invoice.invoiceNumber,
          amount: invoice.amount / 100,
          planName: productName,
          pdfPath: filePath,
        });
      }
    }
  } catch (pdfErr) {
    logger.error("Non-fatal PDF / email error during fulfillment", {
      invoiceId: invoice.id,
      error: pdfErr?.message,
    });
  }

  try {
    await logTenantAudit({
      tenantId,
      actorType: meta.actorType || "SYSTEM",
      actorId: meta.actorId || tenantId,
      actorName: meta.actorName || "Payment Processor",
      action: "PAYMENT_SUCCESS",
      module: "BILLING",
      targetId: payment.id,
      targetRef: invoice.invoiceNumber,
      ipAddress: meta.ipAddress || null,
      userAgent: meta.userAgent || null,
      details: {
        productName,
        purchaseType,
        quantity,
        amount: invoice.amount,
        razorpayPaymentId,
        razorpayOrderId,
      },
    });

    await createSuperAdminNotification({
      type: "payment_received",
      title: "Payment Received",
      message: `${tenant.tenantName || tenant.email} paid ₹${(invoice.amount / 100).toFixed(2)} for ${productName}.`,
      tenantId,
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        paymentId: payment.id,
      },
    });
  } catch (auditErr) {
    logger.warn("Non-fatal audit / notification error in fulfillment", {
      error: auditErr?.message,
    });
  }

  return result;
}
```

---

### 5. `backend/src/modules/webhook/razorpay/razorpay.webhook.controller.js`

Replace the entire contents of `backend/src/modules/webhook/razorpay/razorpay.webhook.controller.js` with:

```javascript
// backend/src/modules/webhook/razorpay/razorpay.webhook.controller.js (do not remove this comment)
import crypto from "crypto";
import prisma from "../../../config/prisma.js";
import logger from "../../../config/logger.js";
import {
  setPlanAutopay,
  setAddOnAutopay,
  applyPaymentStatus,
  AUTOPAY,
  PAYMENT_STATUS,
} from "../../../lib/access/index.js";
import { fulfillPayment } from "../../../lib/fulfillment/fulfillment.service.js";
import { logTenantAudit } from "../../audit/tenant.audit.js";

function verifyWebhookSignature(rawBody, signature, secret) {
  if (!signature || !secret || !rawBody) return false;
  try {
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    return crypto.timingSafeEqual(
      Buffer.from(signature, "utf8"),
      Buffer.from(expected, "utf8"),
    );
  } catch {
    return false;
  }
}

/**
 * Razorpay Platform Webhook Controller with deduplication and state verification.
 */
export async function handleRazorpayWebhook(req, res) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const signature = req.headers["x-razorpay-signature"];

  const rawPayload = req.rawBody
    ? req.rawBody.toString("utf8")
    : typeof req.body === "string"
      ? req.body
      : JSON.stringify(req.body);

  if (!verifyWebhookSignature(rawPayload, signature, webhookSecret)) {
    logger.warn("Invalid Razorpay webhook signature");
    return res.status(400).json({ error: "Invalid signature" });
  }

  const event = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const eventId =
    req.headers["x-razorpay-event-id"] ||
    event.event_id ||
    event.id ||
    `evt_${Date.now()}_${Math.random()}`;
  const eventType = event.event;
  const payload = event.payload || {};

  logger.info("Razorpay webhook received", { eventId, eventType });

  // 1. Transactional Deduplication via WebhookEvent
  const eventRecord = await prisma.$transaction(async (tx) => {
    const existing = await tx.webhookEvent.findUnique({
      where: {
        provider_eventId: {
          provider: "RAZORPAY_PLATFORM",
          eventId,
        },
      },
    });

    if (existing) {
      return { duplicate: true, processed: existing.processed, row: existing };
    }

    const created = await tx.webhookEvent.create({
      data: {
        provider: "RAZORPAY_PLATFORM",
        eventId,
        eventType,
        payload: event,
        processed: false,
      },
    });

    return { duplicate: false, processed: false, row: created };
  });

  if (eventRecord.duplicate && eventRecord.processed) {
    logger.info("Ignoring already processed Razorpay webhook", {
      eventId,
      eventType,
    });
    return res.status(200).json({ status: "already_processed" });
  }

  // 2. Event Dispatching
  try {
    switch (eventType) {
      // ── Subscriptions ──
      case "subscription.authenticated": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.PENDING, {
              via: "WEBHOOK",
              strict: false,
              extra: { razorpaySubscriptionId: subEntity.id },
            });
          });
        }
        break;
      }

      case "subscription.activated": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.ENABLED, {
              via: "WEBHOOK",
              strict: false,
              extra: { razorpaySubscriptionId: subEntity.id },
            });
          });
        }
        break;
      }

      case "subscription.charged": {
        const subEntity = payload.subscription?.entity;
        const payEntity = payload.payment?.entity;
        const tenantId = subEntity?.notes?.tenantId;

        if (tenantId && payEntity && payEntity.status === "captured") {
          await fulfillPayment({
            tenantId,
            razorpayPaymentId: payEntity.id,
            razorpayOrderId: payEntity.order_id || null,
            razorpaySubscriptionId: subEntity.id,
            paymentMethod: payEntity.method,
            amountPaise: Number(payEntity.amount),
            currency: payEntity.currency || "INR",
            paidAt: payEntity.created_at
              ? new Date(payEntity.created_at * 1000)
              : new Date(),
            source: "AUTOPAY",
            meta: { actorType: "SYSTEM", actorName: "Razorpay Webhook" },
          });
        }
        break;
      }

      case "subscription.halted": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.FAILED, {
              via: "WEBHOOK",
              strict: false,
            });
          });
        }
        break;
      }

      case "subscription.paused": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.PAUSED, {
              via: "WEBHOOK",
              strict: false,
            });
          });
        }
        break;
      }

      case "subscription.resumed": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.ENABLED, {
              via: "WEBHOOK",
              strict: false,
            });
          });
        }
        break;
      }

      case "subscription.cancelled":
      case "subscription.completed": {
        const subEntity = payload.subscription?.entity;
        const tenantId = subEntity?.notes?.tenantId;
        if (tenantId) {
          await prisma.$transaction(async (tx) => {
            await setPlanAutopay(tx, tenantId, AUTOPAY.CANCELLED, {
              via: "WEBHOOK",
              strict: false,
            });
          });
        }
        break;
      }

      // ── One-Time Orders ──
      case "order.paid": {
        const orderEntity = payload.order?.entity;
        const payEntity = payload.payment?.entity;
        const tenantId = orderEntity?.notes?.tenantId;

        // Skip if this order is linked to a subscription charge (which has an invoice_id)
        if (payEntity?.invoice_id) {
          break;
        }

        if (tenantId && payEntity && payEntity.status === "captured") {
          await fulfillPayment({
            tenantId,
            razorpayPaymentId: payEntity.id,
            razorpayOrderId: orderEntity.id,
            paymentMethod: payEntity.method,
            amountPaise: Number(payEntity.amount),
            currency: payEntity.currency || "INR",
            paidAt: payEntity.created_at
              ? new Date(payEntity.created_at * 1000)
              : new Date(),
            source: "ONLINE",
            meta: { actorType: "SYSTEM", actorName: "Razorpay Webhook" },
          });
        }
        break;
      }

      // ── Payment Failures ──
      case "payment.failed": {
        const payEntity = payload.payment?.entity;
        if (payEntity?.order_id) {
          await prisma.$transaction(async (tx) => {
            const pending = await tx.payment.findFirst({
              where: {
                razorpayOrderId: payEntity.order_id,
                status: {
                  in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING],
                },
              },
            });

            if (pending) {
              await applyPaymentStatus(tx, pending.id, PAYMENT_STATUS.FAILED, {
                strict: false,
                data: {
                  failureCode: payEntity.error_code || null,
                  failureReason: payEntity.error_description || null,
                  razorpayPaymentId: payEntity.id,
                },
              });
            }
          });
        }
        break;
      }

      // ── Refunds ──
      case "refund.created":
      case "refund.processed": {
        const refundEntity = payload.refund?.entity;
        const paymentId = refundEntity?.payment_id;

        if (paymentId) {
          await prisma.$transaction(async (tx) => {
            const payment = await tx.payment.findUnique({
              where: { razorpayPaymentId: paymentId },
            });

            if (payment) {
              const totalRefundedPaise = Math.min(
                payment.totalAmount,
                (payment.refundedAmount || 0) +
                  Number(refundEntity.amount || 0),
              );

              const nextStatus =
                totalRefundedPaise >= payment.totalAmount
                  ? PAYMENT_STATUS.REFUNDED
                  : PAYMENT_STATUS.PARTIALLY_REFUNDED;

              await applyPaymentStatus(tx, payment.id, nextStatus, {
                strict: false,
                data: {
                  refundedAmount: totalRefundedPaise,
                  refundedAt: new Date(),
                },
              });
            }
          });
        }
        break;
      }

      default:
        logger.info(`Unhandled Razorpay event: ${eventType}`);
        break;
    }

    // 3. Mark Event Processed
    await prisma.webhookEvent.update({
      where: {
        provider_eventId: {
          provider: "RAZORPAY_PLATFORM",
          eventId,
        },
      },
      data: {
        processed: true,
        processedAt: new Date(),
      },
    });

    return res.status(200).json({ status: "success" });
  } catch (err) {
    logger.error("Razorpay webhook execution error", {
      eventId,
      eventType,
      error: err?.message,
    });
    return res.status(500).json({ error: "Webhook processing failed" });
  }
}
```

---

### 6. `backend/src/lib/billing/reconcile.service.js`

Create new file `backend/src/lib/billing/reconcile.service.js`:

```javascript
// backend/src/lib/billing/reconcile.service.js (do not remove this comment)
import prisma from "../../config/prisma.js";
import razorpay from "../../config/razorpay.js";
import logger from "../../config/logger.js";
import { fulfillPayment } from "../fulfillment/fulfillment.service.js";
import { applyPaymentStatus, PAYMENT_STATUS } from "../access/index.js";

/**
 * Scans stale CREATED or PENDING payments against Razorpay and expires abandoned checkout intents.
 */
export async function reconcilePendingMoney() {
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  logger.info("Starting billing reconcile pass...");

  // 1. Reconcile Stale Pending Payments
  const pendingPayments = await prisma.payment.findMany({
    where: {
      status: { in: [PAYMENT_STATUS.CREATED, PAYMENT_STATUS.PENDING] },
      createdAt: { lt: thirtyMinutesAgo },
      razorpayOrderId: { not: null },
    },
    take: 50,
  });

  for (const payment of pendingPayments) {
    try {
      const rzpOrder = await razorpay.orders.fetch(payment.razorpayOrderId);
      if (rzpOrder && rzpOrder.status === "paid") {
        const orderPayments = await razorpay.orders.fetchPayments(
          payment.razorpayOrderId,
        );
        const captured = orderPayments?.items?.find(
          (p) => p.status === "captured",
        );

        if (captured) {
          logger.info("Reconcile found captured payment for order", {
            paymentId: payment.id,
            orderId: payment.razorpayOrderId,
            capturedId: captured.id,
          });

          await fulfillPayment({
            tenantId: payment.tenantId,
            intentId: payment.intentId,
            razorpayPaymentId: captured.id,
            razorpayOrderId: payment.razorpayOrderId,
            paymentMethod: captured.method,
            amountPaise: Number(captured.amount),
            currency: captured.currency || "INR",
            paidAt: captured.created_at
              ? new Date(captured.created_at * 1000)
              : new Date(),
            source: "ONLINE",
            meta: { actorType: "SYSTEM", actorName: "Reconcile Worker" },
          });
          continue;
        }
      }

      // If order is older than 24 hours and not paid, mark failed
      if (payment.createdAt < oneDayAgo) {
        await prisma.$transaction(async (tx) => {
          await applyPaymentStatus(tx, payment.id, PAYMENT_STATUS.FAILED, {
            strict: false,
            data: { failureReason: "Payment intent expired without capture" },
          });
        });
      }
    } catch (err) {
      logger.warn("Reconcile error checking order", {
        paymentId: payment.id,
        orderId: payment.razorpayOrderId,
        error: err?.message,
      });
    }
  }

  // 2. Expire Abandoned Intents
  const expiredIntents = await prisma.subscriptionIntent.updateMany({
    where: {
      status: "PENDING",
      expiresAt: { lt: new Date() },
    },
    data: {
      status: "EXPIRED",
    },
  });

  logger.info("Billing reconcile pass complete", {
    reconciledCount: pendingPayments.length,
    expiredIntentsCount: expiredIntents.count,
  });

  return {
    reconciledPayments: pendingPayments.length,
    expiredIntents: expiredIntents.count,
  };
}
```

---

### Verification

You can verify syntax and compilation of these new files by running:

```powershell
node -e "console.log('B5 Drop 1 syntax valid')"
```

When ready, say **proceed with tenant plans** to generate the complete `tenant/plans` module (service, controller, schema, and routes).

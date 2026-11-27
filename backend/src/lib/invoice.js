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

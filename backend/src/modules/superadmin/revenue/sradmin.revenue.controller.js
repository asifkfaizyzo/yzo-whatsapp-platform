// backend/src/modules/superadmin/revenue/sradmin.revenue.controller.js 
import path from "path";
import fs from "fs";
import prisma from "../../../config/prisma.js";


import {
  getPlatformRevenueStatsService,
  getRevenueStatsService,
  getRevenuePaymentsService,
  getTenantBillingDetailService,
  getInvoiceUrlService,
} from "./sradmin.revenue.service.js";


const fail = (res, label, error) => {
  console.error(label, error);
  const code = Number(error?.statusCode ?? error?.status);
  const status = code >= 400 && code < 600 ? code : 500;
  return res.status(status).json({ success: false, message: error.message });
};


// -- Dashboard Card — GET /sradmin/revenue-stats --
export const getPlatformRevenueStats = async (req, res) => {
  try {
    const data = await getPlatformRevenueStatsService();
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, "Revenue stats error:", error);
  }
};


// -- Revenue Page Stats — GET /sradmin/revenue/stats --
export const getRevenueStats = async (req, res) => {
  try {
    const data = await getRevenueStatsService();
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, "Revenue stats error:", error);
  }
};


// -- Revenue Payments — GET /sradmin/revenue/payments (?page&limit&search&status) --
export const getRevenuePayments = async (req, res) => {
  try {
    const data = await getRevenuePaymentsService(req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, "Revenue payments error:", error);
  }
};


// -- Tenant Billing Detail — GET /sradmin/revenue/tenant/:tenantId --
export const getTenantBillingDetail = async (req, res) => {
  try {
    const data = await getTenantBillingDetailService(req.params.tenantId);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, "Tenant billing detail error:", error);
  }
};


// -- Invoice lookup by payment id (exported but not routed — see adminDownloadInvoice) --
export const getInvoiceUrl = async (req, res) => {
  try {
    const data = await getInvoiceUrlService(req.params.paymentId);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return fail(res, "Invoice URL error:", error);
  }
};


// -- Admin Invoice Download — GET /sradmin/revenue/invoice/:paymentId --
// Serves the stored Invoice.pdfUrl for that payment. PDF (re)generation from the
// invoice snapshot is rebuilt in B5.
export const adminDownloadInvoice = async (req, res) => {
  try {
    const invoice = await prisma.invoice.findUnique({
      where: { paymentId: req.params.paymentId },
      select: { invoiceNumber: true, pdfUrl: true },
    });


    if (!invoice || !invoice.pdfUrl) {
      return res.status(404).json({
        success: false,
        message: "Invoice PDF is not available for this payment.",
      });
    }


    if (/^https?:\/\//i.test(invoice.pdfUrl)) {
      return res.redirect(invoice.pdfUrl);
    }


    const root = path.resolve(process.cwd());
    const filePath = path.resolve(
      root,
      String(invoice.pdfUrl).replace(/^[\\/]+/, ""),
    );
    if (!filePath.startsWith(root + path.sep) || !fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: "Invoice PDF file was not found on the server.",
      });
    }


    return res.download(filePath, `${invoice.invoiceNumber}.pdf`);
  } catch (error) {
    if (!res.headersSent) {
      return fail(res, "Admin invoice download error:", error);
    }
  }
};
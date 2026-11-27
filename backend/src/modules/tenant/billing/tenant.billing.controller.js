// backend/src/modules/tenant/billing/tenant.billing.controller.js (do not remove this comment)
import path from "path";
import {
  getBillingOverviewService,
  getBillingDetailsService,
  listTenantInvoicesService,
  listTenantPaymentsService,
  downloadTenantInvoicePdfService,
  downloadTenantInvoicePdfByPaymentIdService,
  cancelSubscriptionService,
  pauseSubscriptionService,
  resumeSubscriptionService,
} from "./tenant.billing.service.js";
import { success } from "../../../utils/response.js";

function extractAuditMeta(req) {
  return {
    actorId: req.user?.id || req.tenant?.id || null,
    actorName: req.user?.name || req.tenant?.tenantName || req.tenant?.email || null,
    ipAddress: req.ip || req.headers["x-forwarded-for"] || null,
    userAgent: req.get("user-agent") || null,
  };
}

export async function getBillingOverview(req, res, next) {
  try {
    const data = await getBillingOverviewService(req.tenant.id);
    return success(res, data, "Billing overview fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function getBillingDetails(req, res, next) {
  try {
    const data = await getBillingDetailsService(req.tenant.id);
    return success(res, data, "Billing details fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function listTenantInvoices(req, res, next) {
  try {
    const data = await listTenantInvoicesService(req.tenant.id, req.query);
    return success(res, data, "Invoices fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function listTenantPayments(req, res, next) {
  try {
    const data = await listTenantPaymentsService(req.tenant.id, req.query);
    return success(res, data, "Payments fetched successfully");
  } catch (err) {
    return next(err);
  }
}

export async function downloadTenantInvoicePdf(req, res, next) {
  try {
    const { invoice, filePath } = await downloadTenantInvoicePdfService(
      req.tenant.id,
      req.params.invoiceId,
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${invoice.invoiceNumber}.pdf"`,
    );

    return res.sendFile(path.resolve(filePath));
  } catch (err) {
    return next(err);
  }
}

export async function downloadTenantInvoicePdfByPaymentId(req, res, next) {
  try {
    const { invoice, filePath } = await downloadTenantInvoicePdfByPaymentIdService(
      req.tenant.id,
      req.params.paymentId,
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${invoice.invoiceNumber}.pdf"`,
    );

    return res.sendFile(path.resolve(filePath));
  } catch (err) {
    return next(err);
  }
}

export async function cancelSubscription(req, res, next) {
  try {
    const data = await cancelSubscriptionService(
      req.tenant.id,
      req.body,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}

export async function pauseSubscription(req, res, next) {
  try {
    const data = await pauseSubscriptionService(
      req.tenant.id,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}

export async function resumeSubscription(req, res, next) {
  try {
    const data = await resumeSubscriptionService(
      req.tenant.id,
      extractAuditMeta(req),
    );
    return success(res, data, data.message);
  } catch (err) {
    return next(err);
  }
}
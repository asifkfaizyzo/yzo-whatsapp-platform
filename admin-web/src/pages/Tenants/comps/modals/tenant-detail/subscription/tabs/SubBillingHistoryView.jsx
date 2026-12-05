// admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/tabs/SubBillingHistoryView.jsx (do not remove this comment)
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faReceipt,
  faCreditCard,
  faFileInvoiceDollar,
  faExternalLinkAlt,
  faRotateLeft,
  faHashtag,
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../../TenantBadges';
import { formatDate, formatDateTime } from '../../../../../tenant.constants';

const CARD_SHELL =
  'bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]';

const formatCurrency = (amountPaise, amountInr, currency = 'INR') => {
  const symbol = currency === 'USD' ? '$' : '₹';
  if (amountPaise !== undefined && amountPaise !== null) {
    return `${symbol}${(Number(amountPaise) / 100).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (amountInr !== undefined && amountInr !== null) {
    return `${symbol}${Number(amountInr).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return '—';
};

const getPaymentTone = (status = '') => {
  switch (status.toUpperCase()) {
    case 'CAPTURED':
    case 'SUCCEEDED':
    case 'PAID':
    case 'VERIFIED':
      return 'emerald';
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return 'amber';
    case 'FAILED':
    case 'DECLINED':
      return 'rose';
    default:
      return 'slate';
  }
};

const getInvoiceTone = (status = '') => {
  switch (status.toUpperCase()) {
    case 'PAID':
      return 'emerald';
    case 'ISSUED':
    case 'OPEN':
    case 'PENDING':
      return 'amber';
    case 'VOID':
    case 'CANCELLED':
    case 'UNCOLLECTIBLE':
      return 'rose';
    default:
      return 'slate';
  }
};

const SubBillingHistoryView = ({
  recentPayments = [],
  recentInvoices = [],
}) => {
  const [viewFilter, setViewFilter] = useState('ALL'); // 'ALL' | 'PAYMENTS' | 'INVOICES'

  return (
    <div className="space-y-4">
      {/* Header & View Switcher Card */}
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faReceipt} className="text-sm" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 tracking-tight truncate">
              Billing Transactions &amp; Tax Invoices
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Audit trail of online Razorpay captures, offline payments, refunds, and generated invoices.
            </p>
          </div>
        </div>

        {/* Recessed Pill Dock Filter Switcher */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70 shrink-0">
          {[
            { id: 'ALL', label: 'All Records' },
            { id: 'PAYMENTS', label: `Payments (${recentPayments.length})` },
            { id: 'INVOICES', label: `Invoices (${recentInvoices.length})` },
          ].map((tab) => {
            const isActive = viewFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewFilter(tab.id)}
                className={`relative h-7 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center transition-colors focus:outline-none ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="billingHistoryFilterPill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recent Payments Section */}
      {(viewFilter === 'ALL' || viewFilter === 'PAYMENTS') && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
              <FontAwesomeIcon icon={faCreditCard} className="text-xs text-[#125FE2]" />
              <span>Recent Payment Transactions</span>
            </h5>
            <span className="text-[11px] text-slate-400 font-medium tnum">
              {recentPayments.length} {recentPayments.length === 1 ? 'transaction' : 'transactions'}
            </span>
          </div>

          {recentPayments.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
              <FontAwesomeIcon icon={faCreditCard} className="text-xl text-slate-300" />
              <p className="font-semibold text-slate-600">No payment records found</p>
              <p>There are no online or offline payment records recorded for this tenant.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-left text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Transaction / Reference</th>
                    <th className="py-3 px-3">Method &amp; Source</th>
                    <th className="py-3 px-3">Amount</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Refunds</th>
                    <th className="py-3 px-4">Paid Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentPayments.map((pmt) => {
                    const ref =
                      pmt.razorpayPaymentId ||
                      pmt.reference ||
                      pmt.transactionReference ||
                      pmt.id;
                    const status = pmt.status || 'CAPTURED';
                    const hasRefund =
                      pmt.refundedAmountPaise > 0 ||
                      pmt.refundStatus ||
                      status.includes('REFUND');

                    return (
                      <tr
                        key={pmt.id || ref}
                        className="hover:bg-[#F8FAFC] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-800 flex items-center gap-1.5">
                            <FontAwesomeIcon
                              icon={faHashtag}
                              className="text-[10px] text-slate-400"
                            />
                            <span>{ref || '—'}</span>
                          </div>
                          {pmt.razorpayOrderId && (
                            <div className="font-mono text-[10.5px] text-slate-400 mt-0.5">
                              Order: {pmt.razorpayOrderId}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">
                            {pmt.method || pmt.paymentMethod || 'ONLINE'}
                          </div>
                          {pmt.source && (
                            <div className="text-[10.5px] text-slate-400 mt-0.5">
                              {pmt.source}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap tnum">
                          {formatCurrency(
                            pmt.amountPaise,
                            pmt.amount,
                            pmt.currency
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone={getPaymentTone(status)}>
                            {status}
                          </ToneBadge>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          {hasRefund ? (
                            <div className="inline-flex items-center gap-1.5 text-amber-700 font-semibold text-[11px] tnum">
                              <FontAwesomeIcon
                                icon={faRotateLeft}
                                className="text-[10px]"
                              />
                              <span>
                                {pmt.refundedAmountPaise
                                  ? formatCurrency(
                                      pmt.refundedAmountPaise,
                                      null,
                                      pmt.currency
                                    )
                                  : pmt.refundStatus || 'Refunded'}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-slate-500 tnum whitespace-nowrap">
                          {formatDateTime(pmt.paidAt || pmt.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Recent Invoices Section */}
      {(viewFilter === 'ALL' || viewFilter === 'INVOICES') && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
              <FontAwesomeIcon
                icon={faFileInvoiceDollar}
                className="text-xs text-[#125FE2]"
              />
              <span>Recent Tax Invoices</span>
            </h5>
            <span className="text-[11px] text-slate-400 font-medium tnum">
              {recentInvoices.length} {recentInvoices.length === 1 ? 'invoice' : 'invoices'}
            </span>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
              <FontAwesomeIcon icon={faFileInvoiceDollar} className="text-xl text-slate-300" />
              <p className="font-semibold text-slate-600">No invoices generated</p>
              <p>There are no tax invoices generated for this tenant yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-left text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-3">Plan / Description</th>
                    <th className="py-3 px-3">Total (incl. Tax)</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Issued / Paid</th>
                    <th className="py-3 px-4 text-right">Document</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {recentInvoices.map((inv) => {
                    const invNum =
                      inv.invoiceNumber || inv.number || inv.id?.slice(0, 10);
                    const status = inv.status || 'PAID';
                    const pdfUrl = inv.pdfUrl || inv.invoiceUrl || null;

                    return (
                      <tr
                        key={inv.id || invNum}
                        className="hover:bg-[#F8FAFC] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {invNum || '—'}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">
                            {inv.planName ||
                              inv.description ||
                              'Subscription Invoice'}
                          </div>
                          {inv.billingCycle && (
                            <div className="text-[10.5px] text-slate-400 mt-0.5">
                              Cycle: {inv.billingCycle}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900 tnum">
                            {formatCurrency(
                              inv.totalPaise ?? inv.amountPaise,
                              inv.total ?? inv.amount,
                              inv.currency
                            )}
                          </div>
                          {(inv.taxPaise !== undefined ||
                            inv.gstPaise !== undefined) && (
                            <div className="text-[10.5px] text-slate-400 tnum mt-0.5">
                              Tax:{' '}
                              {formatCurrency(
                                inv.taxPaise ?? inv.gstPaise,
                                null,
                                inv.currency
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone={getInvoiceTone(status)}>
                            {status}
                          </ToneBadge>
                        </td>

                        <td className="py-3 px-3 text-[11px] text-slate-500 tnum whitespace-nowrap">
                          <div>
                            Issued:{' '}
                            <span className="font-medium text-slate-700">
                              {formatDate(inv.issuedAt || inv.createdAt)}
                            </span>
                          </div>
                          {inv.paidAt && (
                            <div className="mt-0.5">
                              Paid:{' '}
                              <span className="font-medium text-slate-700">
                                {formatDate(inv.paidAt)}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {pdfUrl ? (
                            <a
                              href={pdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="h-7 px-2.5 rounded-lg border border-slate-200/80 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <span>PDF</span>
                              <FontAwesomeIcon
                                icon={faExternalLinkAlt}
                                className="text-[10px] text-slate-400"
                              />
                            </a>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SubBillingHistoryView;
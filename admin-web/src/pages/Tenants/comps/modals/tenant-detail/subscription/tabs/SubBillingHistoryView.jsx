// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubBillingHistoryView.jsx (do not remove this comment)
import React, { useState } from 'react';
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
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';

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
      {/* Header & View Switcher */}
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faReceipt} className="text-sm" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              Billing Transactions &amp; Tax Invoices
            </h4>
            <p className="text-xs text-slate-500">
              Audit trail of online Razorpay captures, offline payments, refunds, and generated invoices.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100">
          {[
            { id: 'ALL', label: 'All Records' },
            { id: 'PAYMENTS', label: `Payments (${recentPayments.length})` },
            { id: 'INVOICES', label: `Invoices (${recentInvoices.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewFilter(tab.id)}
              className={`h-7 px-3 rounded-lg text-xs font-semibold transition-all ${
                viewFilter === tab.id
                  ? 'bg-white text-[#125FE2] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Recent Payments Section */}
      {(viewFilter === 'ALL' || viewFilter === 'PAYMENTS') && (
        <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <FontAwesomeIcon icon={faCreditCard} className="text-[#125FE2]" />
              Recent Payment Transactions ({recentPayments.length})
            </h5>
          </div>

          {recentPayments.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No payment records found for this tenant.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">Transaction / Reference</th>
                    <th className="py-2.5 px-3">Method &amp; Source</th>
                    <th className="py-2.5 px-3">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Refunds</th>
                    <th className="py-2.5 px-4">Paid Date</th>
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
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-800 flex items-center gap-1">
                            <FontAwesomeIcon
                              icon={faHashtag}
                              className="text-[10px] text-slate-400"
                            />
                            <span>{ref || '—'}</span>
                          </div>
                          {pmt.razorpayOrderId && (
                            <div className="font-mono text-[10.5px] text-slate-400">
                              Order: {pmt.razorpayOrderId}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-700">
                            {pmt.method || pmt.paymentMethod || 'ONLINE'}
                          </div>
                          {pmt.source && (
                            <div className="text-[10.5px] text-slate-400">
                              {pmt.source}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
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
                            <div className="inline-flex items-center gap-1 text-amber-700 font-semibold text-[11px]">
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
        <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <FontAwesomeIcon
                icon={faFileInvoiceDollar}
                className="text-[#125FE2]"
              />
              Recent Tax Invoices ({recentInvoices.length})
            </h5>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No invoices generated for this tenant yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">Invoice #</th>
                    <th className="py-2.5 px-3">Plan / Description</th>
                    <th className="py-2.5 px-3">Total (incl. Tax)</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Issued / Paid</th>
                    <th className="py-2.5 px-4 text-right">Document</th>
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
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-bold text-slate-800">
                          {invNum || '—'}
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">
                            {inv.planName ||
                              inv.description ||
                              'Subscription Invoice'}
                          </div>
                          {inv.billingCycle && (
                            <div className="text-[10.5px] text-slate-400">
                              Cycle: {inv.billingCycle}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">
                            {formatCurrency(
                              inv.totalPaise ?? inv.amountPaise,
                              inv.total ?? inv.amount,
                              inv.currency
                            )}
                          </div>
                          {(inv.taxPaise !== undefined ||
                            inv.gstPaise !== undefined) && (
                            <div className="text-[10.5px] text-slate-400 tnum">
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
                            {formatDate(inv.issuedAt || inv.createdAt)}
                          </div>
                          {inv.paidAt && (
                            <div>Paid: {formatDate(inv.paidAt)}</div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {pdfUrl ? (
                            <a
                              href={pdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <span>PDF</span>
                              <FontAwesomeIcon
                                icon={faExternalLinkAlt}
                                className="text-[10px]"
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

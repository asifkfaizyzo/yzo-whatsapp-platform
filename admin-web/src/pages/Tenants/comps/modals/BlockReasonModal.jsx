// admin-web/src/pages/Tenants/comps/modals/BlockReasonModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { ShieldAlert, AlertCircle, X, Loader2 } from 'lucide-react';
import { blockTenant } from '../../../../api/tenants';

export default function BlockReasonModal({ isOpen, onClose, tenant, onBlocked }) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setErrorMessage('');
    }
  }, [isOpen]);

  if (!isOpen || !tenant) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setErrorMessage('Reason must be at least 5 characters long.');
      return;
    }
    if (trimmed.length > 500) {
      setErrorMessage('Reason must not exceed 500 characters.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await blockTenant(tenant.id, { reason: trimmed });
      onBlocked?.(tenant.id);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to block tenant account.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isReasonValid = reason.trim().length >= 5 && reason.trim().length <= 500;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-md bg-white rounded-xl shadow-2xl border border-[#E5E9F0] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E9F0] bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-50 flex items-center justify-center text-rose-600">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Block Tenant Account
              </h2>
              <p className="text-xs text-slate-500">
                Suspend workspace access and terminate sessions
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <form id="block-tenant-form" onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs leading-relaxed">
            Blocking <span className="font-semibold text-amber-950">{tenant.tenantName}</span> will immediately terminate all active sessions, invalidate tokens, and prevent all agents from signing in.
          </div>

          {errorMessage && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-medium text-slate-700">
                Reason for Blocking <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-400 tnum">
                {reason.trim().length} / 500
              </span>
            </div>
            <textarea
              required
              rows={4}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder="State the administrative or compliance reason for blocking this workspace (minimum 5 characters)..."
              className="w-full px-3 py-2 text-sm bg-white border border-[#E5E9F0] rounded-md text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-rose-500 focus:border-rose-500"
            />
          </div>
        </form>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5E9F0] bg-[#F5F7FB] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-200/60 rounded-md transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="block-tenant-form"
            disabled={!isReasonValid || isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors shadow-sm disabled:opacity-40"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isSubmitting ? 'Blocking...' : 'Block Account'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
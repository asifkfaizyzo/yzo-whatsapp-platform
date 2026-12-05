// admin-web/src/pages/Tenants/comps/modals/DeleteTenantModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { Trash2, AlertTriangle, AlertCircle, X, Loader2 } from 'lucide-react';
import { deleteTenant } from '../../../../api/tenants';

export default function DeleteTenantModal({ isOpen, onClose, tenant, onDeleted }) {
  const [confirmName, setConfirmName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (isOpen) {
      setConfirmName('');
      setErrorMessage('');
    }
  }, [isOpen]);

  if (!isOpen || !tenant) return null;

  const isAlreadyDeleted = tenant.accountStatus === 'DELETED';
  const expectedName = tenant.tenantName || '';
  const isMatch = confirmName.trim().toLowerCase() === expectedName.trim().toLowerCase();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isMatch) {
      setErrorMessage('Typed confirmation name does not match.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await deleteTenant(tenant.id, { confirmName: confirmName.trim() });
      onDeleted?.(tenant.id);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to delete tenant.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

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
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {isAlreadyDeleted ? 'Permanently Delete Tenant' : 'Delete Tenant'}
              </h2>
              <p className="text-xs text-slate-500">
                {isAlreadyDeleted ? 'Irreversible database purge' : 'Soft delete and revoke access'}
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
        <form id="delete-tenant-form" onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs leading-relaxed space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{isAlreadyDeleted ? 'Destructive Action Warning' : 'Revocation Warning'}</span>
            </div>
            <p>
              {isAlreadyDeleted ? (
                <>
                  This workspace is already marked as DELETED. Proceeding will permanently purge all workspace data, agents, sessions, and configurations from the database.
                </>
              ) : (
                <>
                  This action will soft-delete <span className="font-semibold text-rose-950">{expectedName}</span>, terminate all active agent sessions, and revoke all platform access.
                </>
              )}
            </p>
          </div>

          {errorMessage && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5 leading-normal">
              To confirm, type <span className="font-semibold text-slate-900 select-all">{expectedName}</span> below:
            </label>
            <input
              type="text"
              required
              value={confirmName}
              onChange={(e) => {
                setConfirmName(e.target.value);
                if (errorMessage) setErrorMessage('');
              }}
              placeholder={expectedName}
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
            form="delete-tenant-form"
            disabled={!isMatch || isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md transition-colors shadow-sm disabled:opacity-40"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isSubmitting ? 'Deleting...' : isAlreadyDeleted ? 'Purge Permanently' : 'Delete Tenant'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
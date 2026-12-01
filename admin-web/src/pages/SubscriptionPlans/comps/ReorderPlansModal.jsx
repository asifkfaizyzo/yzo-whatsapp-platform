// admin-web/src/pages/SubscriptionPlans/comps/ReorderPlansModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  X,
  GripVertical,
  Check,
} from 'lucide-react';
import { formatRupees } from '../plans.constants';

export const ReorderPlansModal = ({
  isOpen,
  onClose,
  plans = [],
  onSave,
  loading,
}) => {
  const [orderedPlans, setOrderedPlans] = useState([]);

  useEffect(() => {
    if (plans && plans.length) {
      // Backend reorder requires all NON-ARCHIVED plans
      const reorderable = plans.filter((p) => p.status !== 'ARCHIVED');
      setOrderedPlans(reorderable);
    }
  }, [plans, isOpen]);

  if (!isOpen) return null;

  const moveUp = (index) => {
    if (index === 0) return;
    const next = [...orderedPlans];
    const temp = next[index - 1];
    next[index - 1] = next[index];
    next[index] = temp;
    setOrderedPlans(next);
  };

  const moveDown = (index) => {
    if (index === orderedPlans.length - 1) return;
    const next = [...orderedPlans];
    const temp = next[index + 1];
    next[index + 1] = next[index];
    next[index] = temp;
    setOrderedPlans(next);
  };

  const handleSave = () => {
    const orderedIds = orderedPlans.map((p) => p.id);
    onSave(orderedIds);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={!loading ? onClose : undefined}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
      />

      {/* Modal Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="relative z-10 bg-white rounded-2xl max-w-lg w-full shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] border border-slate-200/80 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 flex items-center justify-center text-[#125FE2] shrink-0">
              <ArrowUpDown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 tracking-tight truncate">
                Reorder Subscription Plans
              </h3>
              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                Adjust display sequence for public pricing cards and tables
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plan List */}
        <div className="p-5 max-h-[60vh] overflow-y-auto [scrollbar-gutter:stable] bg-[#F8FAFC] space-y-2.5">
          {orderedPlans.map((plan, index) => (
            <div
              key={plan.id}
              className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200/85 bg-white hover:border-[#125FE2]/40 transition-all shadow-[0_1px_3px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <GripVertical className="w-4 h-4 text-slate-300 shrink-0" />
                <span className="w-6 h-6 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <span className="text-sm font-bold text-slate-900 truncate block">
                    {plan.name}
                  </span>
                  <div className="text-xs font-medium text-slate-500 tabular-nums">
                    {formatRupees(plan.monthlyPrice)} / mo •{' '}
                    <span className="capitalize">
                      {plan.planType?.toLowerCase()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-3">
                <button
                  type="button"
                  disabled={index === 0 || loading}
                  onClick={() => moveUp(index)}
                  className="p-1.5 rounded-lg border border-slate-200/80 bg-[#F8FAFC] text-slate-600 hover:text-[#125FE2] hover:border-[#125FE2]/30 hover:bg-[#125FE2]/8 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  title="Move Up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={index === orderedPlans.length - 1 || loading}
                  onClick={() => moveDown(index)}
                  className="p-1.5 rounded-lg border border-slate-200/80 bg-[#F8FAFC] text-slate-600 hover:text-[#125FE2] hover:border-[#125FE2]/30 hover:bg-[#125FE2]/8 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  title="Move Down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200/80 bg-white flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className="px-4 py-2 text-xs font-bold text-white bg-[#125FE2] hover:bg-[#0f4fc0] rounded-xl shadow-sm inline-flex items-center gap-1.5 transition-all disabled:opacity-50"
          >
            {loading ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Saving Order...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Save Sequence</span>
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default ReorderPlansModal;
// admin-web/src/pages/SubscriptionPlans/comps/ReorderPlansModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown, X, GripVertical, Check } from 'lucide-react';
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
    <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Reorder Subscription Plans</h3>
            <p className="text-xs text-gray-500">Adjust display sequence for public pricing</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plan List */}
        <div className="p-6 max-h-[60vh] overflow-y-auto space-y-2">
          {orderedPlans.map((plan, index) => (
            <div
              key={plan.id}
              className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-white hover:border-blue-300 transition-colors shadow-sm"
            >
              <div className="flex items-center gap-3">
                <GripVertical className="w-4 h-4 text-gray-400 shrink-0" />
                <div>
                  <span className="text-sm font-bold text-gray-900">{plan.name}</span>
                  <div className="text-xs text-gray-500">
                    {formatRupees(plan.monthlyPrice)} / mo • <span className="capitalize">{plan.planType?.toLowerCase()}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveUp(index)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move Up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={index === orderedPlans.length - 1}
                  onClick={() => moveDown(index)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move Down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{loading ? 'Saving Order...' : 'Save Sequence'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

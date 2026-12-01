// admin-web/src/pages/SubscriptionPlans/comps/PlanActionsMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect } from 'react';
import {
  MoreVertical,
  Edit3,
  Power,
  Trash2,
  Copy,
  Archive,
} from 'lucide-react';

export const PlanActionsMenu = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        title="Plan Actions"
      >
        <MoreVertical className="w-5 h-5" />
      </button>

      {isOpen && (
        <div className="origin-top-right absolute right-0 mt-2 w-52 rounded-xl bg-white shadow-xl border border-gray-100 ring-1 ring-black ring-opacity-5 z-20 py-1 divide-y divide-gray-100 focus:outline-none">
          {/* Main Actions */}
          <div className="py-1">
            {!isArchived && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  onEdit(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 flex items-center space-x-2 transition-colors"
              >
                <Edit3 className="w-4 h-4 text-blue-500" />
                <span>Edit Plan</span>
              </button>
            )}

            {/* Feature 1: Clone Plan */}
            {onClone && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  onClone(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-gray-700 hover:bg-purple-50 hover:text-purple-600 flex items-center space-x-2 transition-colors"
              >
                <Copy className="w-4 h-4 text-purple-500" />
                <span>Duplicate / Clone</span>
              </button>
            )}
          </div>

          {/* Status Lifecycle Actions */}
          {!isArchived && (
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false);
                  onToggleStatus(plan.id);
                }}
                className={`w-full text-left px-4 py-2 text-xs font-medium flex items-center space-x-2 transition-colors ${
                  isActive
                    ? 'text-amber-700 hover:bg-amber-50'
                    : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Power className={`w-4 h-4 ${isActive ? 'text-amber-500' : 'text-emerald-500'}`} />
                <span>{isActive ? 'Deprecate Plan' : 'Reactivate Plan'}</span>
              </button>

              {/* Archive Plan (allowed only when INACTIVE) */}
              {isInactive && onArchive && (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onArchive(plan);
                  }}
                  className="w-full text-left px-4 py-2 text-xs font-medium text-purple-700 hover:bg-purple-50 flex items-center space-x-2 transition-colors"
                >
                  <Archive className="w-4 h-4 text-purple-500" />
                  <span>Archive Plan</span>
                </button>
              )}
            </div>
          )}

          {/* Hard Delete Action */}
          {!isArchived && (
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false);
                  onDelete(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 flex items-center space-x-2 transition-colors"
              >
                <Trash2 className="w-4 h-4 text-red-500" />
                <span>Delete Plan</span>
              </button>
            </div>
          )}

          {/* Archived Informative Message */}
          {isArchived && (
            <div className="px-4 py-2 text-[11px] text-gray-400 italic">
              Archived plans are immutable and cannot be edited or reactivated.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

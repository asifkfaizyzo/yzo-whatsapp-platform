// admin-web/src/pages/SubscriptionPlans/comps/PlanActionsMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect } from 'react';
import { MoreVertical, Edit3, Power, Trash2 } from 'lucide-react';

export const PlanActionsMenu = ({ plan, onEdit, onToggleStatus, onDelete }) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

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
        <div className="origin-top-right absolute right-0 mt-2 w-48 rounded-xl bg-white shadow-lg border border-gray-100 ring-1 ring-black ring-opacity-5 z-20 py-1 divide-y divide-gray-100 focus:outline-none">
          <div className="py-1">
            <button
              onClick={() => {
                setIsOpen(false);
                onEdit(plan);
              }}
              className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-blue-50 hover:text-blue-600 flex items-center space-x-2 transition-colors"
            >
              <Edit3 className="w-4 h-4 text-blue-500" />
              <span>Edit Plan</span>
            </button>

            <button
              onClick={() => {
                setIsOpen(false);
                onToggleStatus(plan.id);
              }}
              className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-amber-50 hover:text-amber-600 flex items-center space-x-2 transition-colors"
            >
              <Power className={`w-4 h-4 ${plan.status === 'ACTIVE' ? 'text-amber-500' : 'text-emerald-500'}`} />
              <span>{plan.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</span>
            </button>
          </div>

          <div className="py-1">
            <button
              onClick={() => {
                setIsOpen(false);
                onDelete(plan);
              }}
              className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-red-50 hover:text-red-600 flex items-center space-x-2 transition-colors"
            >
              <Trash2 className="w-4 h-4 text-red-500" />
              <span>Delete Plan</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
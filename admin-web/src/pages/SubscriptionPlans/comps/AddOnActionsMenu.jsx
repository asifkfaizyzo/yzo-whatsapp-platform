// admin-web/src/pages/SubscriptionPlans/comps/AddOnActionsMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faEllipsisV,
  faPen,
  faToggleOn,
  faToggleOff,
  faTrashAlt,
  faLock,
} from '@fortawesome/free-solid-svg-icons';

export default function AddOnActionsMenu({
  addOn,
  onEdit,
  onToggleStatus,
  onDelete,
  isLoading = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleEdit = () => {
    setIsOpen(false);
    onEdit(addOn);
  };

  const handleToggle = () => {
    setIsOpen(false);
    onToggleStatus(addOn);
  };

  const handleDelete = () => {
    setIsOpen(false);
    onDelete(addOn);
  };

  const hasHistory = Boolean(addOn.hasHistory);

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        disabled={isLoading}
        aria-label="Add-on actions"
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-500 transition hover:bg-[#EBF2FE] hover:text-[#125FE2] focus:outline-hidden disabled:opacity-50"
      >
        <FontAwesomeIcon icon={faEllipsisV} className="text-xs" />
      </button>

      {isOpen && (
        <div className="absolute right-0 z-30 mt-1.5 w-48 origin-top-right rounded-xl border border-gray-200 bg-white p-1 shadow-lg ring-1 ring-black/5 focus:outline-hidden animate-in fade-in zoom-in-95 duration-100">
          <button
            type="button"
            onClick={handleEdit}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-gray-700 transition hover:bg-[#EBF2FE] hover:text-[#125FE2]"
          >
            <FontAwesomeIcon icon={faPen} className="text-gray-400" />
            <span>Edit Add-On</span>
          </button>

          <button
            type="button"
            onClick={handleToggle}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-gray-700 transition hover:bg-[#EBF2FE] hover:text-[#125FE2]"
          >
            <FontAwesomeIcon
              icon={addOn.isActive ? faToggleOff : faToggleOn}
              className={addOn.isActive ? 'text-[#1E40AF]' : 'text-gray-400'}
            />
            <span>{addOn.isActive ? 'Deactivate' : 'Activate'}</span>
          </button>

          <div className="my-1 border-t border-gray-100" />

          <button
            type="button"
            onClick={handleDelete}
            disabled={hasHistory}
            title={hasHistory ? 'Cannot delete add-on with historical tenant purchases' : 'Delete add-on'}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
          >
            <FontAwesomeIcon icon={hasHistory ? faLock : faTrashAlt} className="text-xs" />
            <span>{hasHistory ? 'Delete (Locked)' : 'Delete Add-On'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
// admin-web/src/pages/Tenants/comps/ActionMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MoreHorizontal,
  Eye,
  Pencil,
  LogOut,
  ShieldBan,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

const ActionMenu = ({
  tenant,
  onView,
  onEdit,
  onForceLogout,
  onBlock,
  onUnblock,
  onDelete,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const accountStatus = (tenant?.account?.status || 'ACTIVE').toUpperCase();
  const isBlocked = accountStatus === 'BLOCKED';
  const isDeleted = accountStatus === 'DELETED';

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const MENU_WIDTH = 210;
    const MENU_HEIGHT = 240;
    const MARGIN = 6;

    const spaceBelow = viewportHeight - rect.bottom - MARGIN;
    const openUpward = spaceBelow < MENU_HEIGHT && rect.top > spaceBelow;
    const left = Math.max(
      8,
      Math.min(rect.right - MENU_WIDTH, viewportWidth - MENU_WIDTH - 8)
    );

    setPosition({
      width: MENU_WIDTH,
      left,
      ...(openUpward
        ? { bottom: viewportHeight - rect.top + MARGIN, top: 'auto' }
        : { top: rect.bottom + MARGIN, bottom: 'auto' }),
    });
  }, []);

  const handleToggle = (e) => {
    e.stopPropagation();
    if (!isOpen) updatePosition();
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        menuRef.current &&
        !menuRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleScroll = () => setIsOpen(false);
    const handleResize = () => updatePosition();

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, updatePosition]);

  const runAction = (e, callback) => {
    e.stopPropagation();
    setIsOpen(false);
    callback?.(tenant);
  };

  const menu = createPortal(
    <AnimatePresence>
      {isOpen && position && (
        <motion.div
          ref={menuRef}
          initial={{ opacity: 0, scale: 0.95, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: -4 }}
          transition={{ duration: 0.12, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] bg-white border border-slate-200/90 rounded-2xl shadow-[0_12px_32px_-4px_rgba(15,23,42,0.14)] p-1.5 text-xs overflow-hidden"
          style={{
            top: position.top,
            bottom: position.bottom,
            left: position.left,
            width: position.width,
          }}
        >
          {/* Context Header so admin knows which organization they clicked */}
          <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100">
            <p className="font-semibold text-slate-800 truncate">
              {tenant?.tenantName || 'Organization'}
            </p>
            <p className="text-[10.5px] text-slate-400 truncate">
              {tenant?.email || `@${tenant?.username || 'tenant'}`}
            </p>
          </div>

          <button
            type="button"
            onClick={(e) => runAction(e, onView)}
            className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-slate-700 hover:bg-[#125FE2]/[0.08] hover:text-[#125FE2] transition-colors"
          >
            <Eye size={14} className="text-slate-400" />
            <span>View Details</span>
          </button>

          {!isDeleted && (
            <button
              type="button"
              onClick={(e) => runAction(e, onEdit)}
              className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-slate-700 hover:bg-slate-100/80 transition-colors"
            >
              <Pencil size={14} className="text-slate-400" />
              <span>Edit Profile</span>
            </button>
          )}

          {!isDeleted && (
            <button
              type="button"
              onClick={(e) => runAction(e, onForceLogout)}
              className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-slate-700 hover:bg-slate-100/80 transition-colors"
            >
              <LogOut size={14} className="text-slate-400" />
              <span>Force Sign Out</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100" />

          {!isDeleted &&
            (isBlocked ? (
              <button
                type="button"
                onClick={(e) => runAction(e, onUnblock)}
                className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
              >
                <ShieldCheck size={14} className="text-emerald-600" />
                <span>Unblock Account</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => runAction(e, onBlock)}
                className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-amber-700 hover:bg-amber-50 transition-colors"
              >
                <ShieldBan size={14} className="text-amber-600" />
                <span>Block Account</span>
              </button>
            ))}

          <button
            type="button"
            onClick={(e) => runAction(e, onDelete)}
            className="w-full px-2.5 py-2 rounded-xl text-left flex items-center gap-2.5 font-medium text-rose-600 hover:bg-rose-50 transition-colors"
          >
            <Trash2 size={14} className="text-rose-500" />
            <span>
              {isDeleted ? 'Permanently Delete' : 'Delete Organization'}
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className={`p-1.5 rounded-xl transition-all ${
          isOpen
            ? 'bg-[#125FE2] text-white shadow-xs'
            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
        }`}
        title="Actions"
      >
        <MoreHorizontal size={16} />
      </button>
      {menu}
    </>
  );
};

export default ActionMenu;
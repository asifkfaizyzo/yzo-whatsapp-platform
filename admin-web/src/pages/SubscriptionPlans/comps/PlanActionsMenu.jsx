// admin-web/src/pages/SubscriptionPlans/comps/PlanActionsMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEllipsis, faPenToSquare, faPowerOff, faTrashCan, faCopy, faBoxArchive, faLock } from '@fortawesome/free-solid-svg-icons';

export const PlanActionsMenu = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  const hasSubscribers = Boolean(
    (plan.activeSubscribers && plan.activeSubscribers > 0) ||
    plan.locks?.editLocked ||
    (plan.locks?.liveSubscriptions && plan.locks.liveSubscriptions > 0) ||
    plan.hasHistory
  );

  const computePosition = useCallback(() => {
    if (!buttonRef.current) return null;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 208;
    const estimatedHeight = isArchived ? 100 : hasSubscribers ? 165 : 200;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    return {
      top: openUpward ? rect.top - estimatedHeight - 6 : rect.bottom + 6,
      left: Math.max(
        12,
        Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth)
      ),
      openUpward,
    };
  }, [isArchived, hasSubscribers]);

  const handleToggle = (e) => {
    e.stopPropagation();
    if (!isOpen) {
      const nextCoords = computePosition();
      if (nextCoords) {
        setCoords(nextCoords);
      }
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    const handleScrollOrResize = () => setIsOpen(false);

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        className={`w-8 h-8 rounded-lg inline-flex items-center justify-center border transition-colors cursor-pointer ${
          isOpen
            ? 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/30 shadow-2xs'
            : 'bg-white text-slate-500 border-slate-200/80 hover:text-slate-800 hover:bg-slate-50 hover:border-slate-300'
        }`}
        title="Plan Actions"
      >
        <FontAwesomeIcon icon={faEllipsis} className="w-4 h-4" />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && coords && (
              <motion.div
                ref={menuRef}
                initial={{
                  opacity: 0,
                  scale: 0.95,
                  y: coords.openUpward ? 6 : -6,
                }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  scale: 0.95,
                  y: coords.openUpward ? 6 : -6,
                }}
                transition={{ duration: 0.12, ease: 'easeOut' }}
                style={{
                  top: coords.top,
                  left: coords.left,
                  transformOrigin: coords.openUpward
                    ? 'bottom right'
                    : 'top right',
                }}
                onClick={(e) => e.stopPropagation()}
                className="fixed z-[9999] w-52 rounded-xl bg-white border border-slate-200/90 shadow-[0_16px_36px_-8px_rgba(15,23,42,0.16)] py-1.5 divide-y divide-slate-100 focus:outline-none"
              >
                {/* Primary Actions */}
                <div className="px-1.5 py-1 space-y-0.5">
                  {!isArchived && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onEdit(plan);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-[#125FE2]/8 hover:text-[#125FE2] flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <FontAwesomeIcon icon={faPenToSquare} className="w-3.5 h-3.5 text-[#125FE2]" />
                      <span>Edit Plan</span>
                    </button>
                  )}

                  {onClone && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onClone(plan);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-violet-50 hover:text-violet-700 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <FontAwesomeIcon icon={faCopy} className="w-3.5 h-3.5 text-violet-600" />
                      <span>Duplicate / Clone</span>
                    </button>
                  )}
                </div>

                {/* Lifecycle Actions */}
                {!isArchived && (
                  <div className="px-1.5 py-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onToggleStatus(plan.id);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                        isActive
                          ? 'text-amber-700 hover:bg-amber-50'
                          : 'text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      <FontAwesomeIcon
                        icon={faPowerOff}
                        className={`w-3.5 h-3.5 ${
                          isActive ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      />
                      <span>
                        {isActive
                          ? hasSubscribers
                            ? 'Deprecate Plan'
                            : 'Deactivate Plan'
                          : hasSubscribers
                          ? 'Reactivate Plan'
                          : 'Activate Plan'}
                      </span>
                    </button>

                    {isInactive && onArchive && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          onArchive(plan);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-violet-700 hover:bg-violet-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <FontAwesomeIcon icon={faBoxArchive} className="w-3.5 h-3.5 text-violet-600" />
                        <span>Archive Plan</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Destructive Action (Only available if plan has NO active subscribers or history) */}
                {!isArchived && !hasSubscribers && onDelete && (
                  <div className="px-1.5 py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onDelete(plan);
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                    >
                      <FontAwesomeIcon icon={faTrashCan} className="w-3.5 h-3.5 text-rose-500" />
                      <span>Delete Plan</span>
                    </button>
                  </div>
                )}

                {/* Archived Notice */}
                {isArchived && (
                  <div className="px-3 py-2 flex items-start gap-2 text-[11px] text-slate-400">
                    <FontAwesomeIcon icon={faLock} className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      Archived plans are immutable and cannot be reactivated.
                    </span>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};

export default PlanActionsMenu;
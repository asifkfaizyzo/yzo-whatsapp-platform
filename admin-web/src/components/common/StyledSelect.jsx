// admin-web/src/components/common/StyledSelect.jsx (do not remove this comment)
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search, X } from 'lucide-react';

const StyledSelect = ({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Select...',
  error,
  disabled = false,
  icon: Icon = null,
  searchable = false,
  searchPlaceholder = 'Search...',
  required = false,
  optional = false,
  highlightActive = true,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const DROPDOWN_MAX_HEIGHT = searchable ? 280 : 240;
    const MARGIN = 6;
    const spaceBelow = viewportHeight - rect.bottom - MARGIN;
    const spaceAbove = rect.top - MARGIN;
    const openUpward = spaceBelow < DROPDOWN_MAX_HEIGHT && spaceAbove > spaceBelow;
    const dropdownWidth = Math.max(rect.width, 190);
    const clampedLeft = Math.min(rect.left, viewportWidth - dropdownWidth - 8);

    setDropdownPosition({
      width: dropdownWidth,
      left: Math.max(8, clampedLeft),
      ...(openUpward
        ? { bottom: viewportHeight - rect.top + MARGIN, top: 'auto', openUpward: true }
        : { top: rect.bottom + MARGIN, bottom: 'auto', openUpward: false }),
      maxHeight: openUpward
        ? Math.min(spaceAbove, DROPDOWN_MAX_HEIGHT)
        : Math.min(spaceBelow, DROPDOWN_MAX_HEIGHT),
    });
  }, [searchable]);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      updatePosition();
      setSearchQuery('');
    }
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (isOpen && searchable) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 15);
      return () => clearTimeout(timer);
    }
  }, [isOpen, searchable]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (
        triggerRef.current &&
        !triggerRef.current.contains(e.target) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScroll = (e) => {
      if (dropdownRef.current && dropdownRef.current.contains(e.target)) return;
      setIsOpen(false);
    };
    const handleResize = () => updatePosition();
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, updatePosition]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = searchQuery.trim().toLowerCase();
    return options.filter((opt) => {
      const labelMatch = String(opt.label || '').toLowerCase().includes(q);
      const valueMatch = String(opt.value || '').toLowerCase().includes(q);
      const metaMatch = String(opt.meta || '').toLowerCase().includes(q);
      const searchMatch = String(opt.searchText || '').toLowerCase().includes(q);
      return labelMatch || valueMatch || metaMatch || searchMatch;
    });
  }, [options, searchable, searchQuery]);

  const isActive = value !== '' && value !== null && value !== undefined;
  const showHighlighted = highlightActive && isActive;

  const dropdown =
    isOpen && dropdownPosition
      ? createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] bg-white border border-slate-200/90 rounded-xl shadow-[0_14px_34px_-6px_rgba(15,23,42,0.14),0_4px_12px_-2px_rgba(15,23,42,0.06)] flex flex-col overflow-hidden"
            style={{
              top: dropdownPosition.openUpward ? 'auto' : dropdownPosition.top,
              bottom: dropdownPosition.openUpward ? dropdownPosition.bottom : 'auto',
              left: dropdownPosition.left,
              width: dropdownPosition.width,
              maxHeight: dropdownPosition.maxHeight,
            }}
          >
            {searchable && (
              <div className="p-2 border-b border-slate-100 bg-[#F8FAFC] flex items-center gap-2 shrink-0">
                <Search size={13} className="text-slate-400 shrink-0 ml-1" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full text-xs bg-transparent border-0 focus:outline-none text-slate-800 placeholder-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-0.5 rounded text-slate-400 hover:text-slate-600"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            )}

            <div className="overflow-y-auto overscroll-contain flex-1 p-1 space-y-0.5">
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option) => {
                  const isSelected = value === option.value;
                  return (
                    <button
                      key={option.value === '' ? '__empty__' : option.value}
                      type="button"
                      onClick={() => {
                        onChange(option.value);
                        setIsOpen(false);
                        setSearchQuery('');
                      }}
                      className={`w-full px-2.5 py-2 text-xs text-left rounded-lg flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'bg-[#125FE2]/[0.08] text-[#125FE2] font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span className="truncate">{option.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {option.meta && (
                          <span
                            className={`text-[11px] font-mono ${
                              isSelected ? 'text-[#125FE2]/80' : 'text-slate-400'
                            }`}
                          >
                            {option.meta}
                          </span>
                        )}
                        {isSelected && (
                          <Check size={13} className="text-[#125FE2] shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="px-3 py-4 text-xs text-slate-400 text-center">
                  No matching options
                </div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {label && (
        <label className="text-xs text-slate-700 font-medium flex items-center gap-1">
          <span>{label}</span>
          {required && <span className="text-rose-500">*</span>}
          {optional && (
            <span className="text-slate-400 font-normal">(Optional)</span>
          )}
        </label>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        disabled={disabled}
        className={`w-full h-10 px-3 border rounded-xl text-sm text-left flex items-center justify-between gap-2 transition-all duration-150 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
          error
            ? 'border-rose-400 bg-rose-50/50 text-slate-900'
            : isOpen
            ? 'bg-white border-[#125FE2] ring-3 ring-[#125FE2]/12 text-slate-900'
            : showHighlighted
            ? 'bg-[#125FE2]/[0.05] border-[#125FE2]/30 text-[#125FE2] font-medium'
            : 'bg-white border-slate-200/80 text-slate-800 hover:border-slate-300'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {Icon && (
            <Icon
              size={15}
              className={`shrink-0 transition-colors ${
                isOpen || showHighlighted ? 'text-[#125FE2]' : 'text-slate-400'
              }`}
            />
          )}
          <span
            className={`truncate ${
              selectedOption && selectedOption.value !== ''
                ? ''
                : showHighlighted
                ? ''
                : 'text-slate-400 font-normal'
            }`}
          >
            {selectedOption?.label || placeholder}
          </span>
        </div>

        <ChevronDown
          size={15}
          className={`shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#125FE2]' : ''
          } ${showHighlighted ? 'text-[#125FE2]' : 'text-slate-400'}`}
        />
      </button>
      {error && <p className="text-xs text-rose-500">{error}</p>}
      {dropdown}
    </div>
  );
};

export default StyledSelect;

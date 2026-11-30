// admin-web/src/components/common/StyledSelect.jsx
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';

const StyledSelect = ({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Select...',
  error,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const DROPDOWN_MAX_HEIGHT = 240;
    const MARGIN = 8;
    const spaceBelow = viewportHeight - rect.bottom - MARGIN;
    const spaceAbove = rect.top - MARGIN;
    const openUpward = spaceBelow < DROPDOWN_MAX_HEIGHT && spaceAbove > spaceBelow;
    const dropdownWidth = Math.max(rect.width, 180);
    const clampedLeft = Math.min(rect.left, viewportWidth - dropdownWidth - 8);

    setDropdownPosition({
      width: dropdownWidth,
      left: clampedLeft,
      ...(openUpward
        ? { bottom: viewportHeight - rect.top + MARGIN, top: 'auto', openUpward: true }
        : { top: rect.bottom + MARGIN, bottom: 'auto', openUpward: false }),
      maxHeight: openUpward
        ? Math.min(spaceAbove, DROPDOWN_MAX_HEIGHT)
        : Math.min(spaceBelow, DROPDOWN_MAX_HEIGHT),
    });
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) updatePosition();
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (
        triggerRef.current && !triggerRef.current.contains(e.target) &&
        dropdownRef.current && !dropdownRef.current.contains(e.target)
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

  const selectedOption = options.find((opt) => opt.value === value);
  const isActive = value !== '' && value !== null && value !== undefined;

  const dropdown =
    isOpen && dropdownPosition
      ? createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] bg-white border border-[#E5E9F0] rounded-xl shadow-2xl flex flex-col overflow-hidden"
            style={{
              top: dropdownPosition.openUpward ? 'auto' : dropdownPosition.top,
              bottom: dropdownPosition.openUpward ? dropdownPosition.bottom : 'auto',
              left: dropdownPosition.left,
              width: dropdownPosition.width,
              maxHeight: dropdownPosition.maxHeight,
            }}
          >
            <div className="overflow-y-auto overscroll-contain flex-1 py-1">
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-sm text-left flex items-center justify-between transition-colors ${
                    value === option.value
                      ? 'bg-[#125FE2]/[0.07] text-[#125FE2]'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">{option.label}</span>
                  {value === option.value && (
                    <Check size={14} className="text-[#125FE2] flex-shrink-0 ml-2" />
                  )}
                </button>
              ))}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      {label && <label className="text-xs text-slate-500 font-medium">{label}</label>}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        disabled={disabled}
        className={`w-full h-10 px-3 border rounded-lg text-sm text-left flex items-center justify-between gap-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${
          error
            ? 'border-rose-400 bg-rose-50'
            : isActive
            ? 'bg-[#125FE2]/[0.06] border-[#125FE2]/30 text-[#125FE2] font-medium'
            : 'bg-white border-[#E5E9F0] text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className={`flex-1 truncate ${selectedOption ? '' : 'text-slate-400'}`}>
          {selectedOption?.label || placeholder}
        </span>
        <ChevronDown
          size={16}
          className={`flex-shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''} ${
            isActive ? 'text-[#125FE2]' : 'text-slate-400'
          }`}
        />
      </button>
      {error && <p className="text-xs text-rose-500">{error}</p>}
      {dropdown}
    </div>
  );
};

export default StyledSelect;
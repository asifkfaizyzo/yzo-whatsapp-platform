// admin-web/src/components/common/StyledDateFilter.jsx (do not remove this comment)
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, X, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const parseYearMonthDay = (value) => {
  if (!value) return null;
  const s = String(value).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const d = parseInt(parts[2], 10);
  if (Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) return null;
  return { y, m, d, str: s };
};

const StyledDateFilter = ({
  label,
  date,
  setDate,
  formatLabel,
  minYear,
  maxYear,
  minDate,
  maxDate,
  hasError = false,
  disabled = false,
  placeholder = 'Select Date',
  triggerClassName = '',
}) => {
  const normalizedDate = date ? String(date).slice(0, 10) : '';
  const normalizedMinDate = minDate ? String(minDate).slice(0, 10) : '';
  const normalizedMaxDate = maxDate ? String(maxDate).slice(0, 10) : '';

  const todayYear = new Date().getFullYear();
  const startYear = minYear ?? 1900;
  const endYear = maxYear ?? todayYear + 1;

  const [isOpen, setIsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const parsed = parseYearMonthDay(normalizedDate);
    if (parsed && parsed.y >= startYear && parsed.y <= endYear) {
      return new Date(parsed.y, parsed.m - 1, 1);
    }
    return new Date();
  });
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const [positionAbove, setPositionAbove] = useState(false);
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);

  const DROPDOWN_HEIGHT = 320;

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const shouldPositionAbove = spaceBelow < DROPDOWN_HEIGHT && spaceAbove > spaceBelow;
    setPositionAbove(shouldPositionAbove);
    if (shouldPositionAbove) {
      setDropdownPosition({
        bottom: window.innerHeight - rect.top + 4,
        left: rect.left,
      });
    } else {
      setDropdownPosition({
        top: rect.bottom + 4,
        left: rect.left,
      });
    }
  }, []);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen) {
      const parsed = parseYearMonthDay(normalizedDate);
      if (parsed && parsed.y >= startYear && parsed.y <= endYear) {
        setCurrentMonth(new Date(parsed.y, parsed.m - 1, 1));
      }
      updatePosition();
    }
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
    const handleScroll = () => setIsOpen(false);
    const handleResize = () => updatePosition();
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOpen, updatePosition]);

  const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1).getDay();

  const formatDateDisplay = (dateString) => {
    if (!dateString) return null;
    const parsed = parseYearMonthDay(dateString);
    if (parsed) {
      return new Date(parsed.y, parsed.m - 1, parsed.d).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const isDateDisabled = (dateStr) => {
    if (normalizedMinDate && dateStr < normalizedMinDate) return true;
    if (normalizedMaxDate && dateStr > normalizedMaxDate) return true;
    return false;
  };

  const handleDateClick = (day) => {
    if (disabled) return;
    const y = currentMonth.getFullYear();
    const m = currentMonth.getMonth() + 1;
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isDateDisabled(dateStr)) return;
    setDate(dateStr);
    setIsOpen(false);
  };

  const handleClear = (e) => {
    if (e) e.stopPropagation();
    if (disabled) return;
    setDate('');
    setIsOpen(false);
  };

  const changeMonth = (offset) => {
    const next = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1);
    if (next.getFullYear() < startYear || next.getFullYear() > endYear) return;
    setCurrentMonth(next);
  };

  const handleYearChange = (year) => {
    const y = parseInt(year, 10);
    if (Number.isNaN(y)) return;
    const clamped = Math.min(endYear, Math.max(startYear, y));
    setCurrentMonth(new Date(clamped, currentMonth.getMonth(), 1));
  };

  const renderCalendar = () => {
    const totalDays = daysInMonth(currentMonth);
    const startDay = firstDayOfMonth(currentMonth);
    const days = [];
    const todayStr = new Date().toLocaleDateString('en-CA');
    const baseYear = currentMonth.getFullYear();
    const baseMonth = currentMonth.getMonth() + 1;
    for (let i = 0; i < startDay; i++) {
      days.push(<div key={`empty-${i}`} className="h-8" />);
    }
    for (let i = 1; i <= totalDays; i++) {
      const dateStr = `${baseYear}-${String(baseMonth).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
      const isSelected = normalizedDate === dateStr;
      const isToday = todayStr === dateStr;
      const isDisabled = isDateDisabled(dateStr);
      days.push(
        <button
          key={i}
          type="button"
          disabled={isDisabled}
          onClick={() => handleDateClick(i)}
          className={`h-8 w-8 rounded-full text-xs font-medium flex items-center justify-center transition-all ${
            isSelected
              ? 'bg-[#125FE2] text-white shadow-md'
              : isDisabled
                ? 'text-slate-300 cursor-not-allowed'
                : 'text-slate-700 hover:bg-[#125FE2]/[0.08] hover:text-[#125FE2]'
          } ${!isSelected && !isDisabled && isToday ? 'border border-[#125FE2] text-[#125FE2] font-bold' : ''}`}
        >
          {i}
        </button>
      );
    }
    return days;
  };

  const isActive = Boolean(normalizedDate);
  const displayText =
    (formatLabel && formatLabel(normalizedDate || date)) || (isActive ? formatDateDisplay(normalizedDate) : placeholder);

  const getPositionStyle = () => {
    if (!dropdownPosition) return {};
    if (positionAbove) {
      return { bottom: dropdownPosition.bottom, left: dropdownPosition.left };
    }
    return { top: dropdownPosition.top, left: dropdownPosition.left };
  };

  const currentYear = currentMonth.getFullYear();
  const yearOptions = [];
  for (let y = endYear; y >= startYear; y--) yearOptions.push(y);

  const todayStrFull = new Date().toLocaleDateString('en-CA');
  const isTodayDisabled = isDateDisabled(todayStrFull);

  const dropdown =
    isOpen && dropdownPosition
      ? createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] p-4 w-72 bg-white border border-[#E5E9F0] rounded-xl shadow-2xl"
            style={getPositionStyle()}
          >
            <div className="flex items-center justify-between mb-3 gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => changeMonth(-12)}
                  className="px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition"
                >
                  «
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  className="p-1 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-900 transition"
                >
                  <ChevronLeft size={18} />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800">
                  {currentMonth.toLocaleDateString('en-US', { month: 'long' })}
                </span>
                <select
                  value={currentYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="text-xs border border-[#E5E9F0] rounded-md px-2 py-1 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#125FE2]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  className="p-1 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-900 transition"
                >
                  <ChevronRight size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(12)}
                  className="px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition"
                >
                  »
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 mb-2 text-center">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                <span key={day} className="text-xs font-medium text-slate-400">
                  {day}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1 justify-items-center">{renderCalendar()}</div>
            <div className="mt-3 pt-3 border-t border-slate-100 flex justify-between">
              <button
                type="button"
                disabled={isTodayDisabled}
                onClick={() => {
                  if (isTodayDisabled) return;
                  const today = new Date();
                  setDate(today.toLocaleDateString('en-CA'));
                  setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  setIsOpen(false);
                }}
                className={`text-xs font-medium ${isTodayDisabled ? 'text-slate-300 cursor-not-allowed' : 'text-[#125FE2] hover:text-[#1054C7]'}`}
              >
                Today
              </button>
              {normalizedDate && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-xs text-slate-500 hover:text-rose-600 font-medium"
                >
                  Clear
                </button>
              )}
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
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full h-10 px-3 border rounded-lg text-sm text-left flex items-center justify-between gap-2 shadow-sm focus:outline-none focus:ring-2 transition-all duration-200 ${triggerClassName} ${
          hasError
            ? 'bg-rose-50/40 border-rose-300 text-slate-700 focus:ring-rose-500/15 focus:border-rose-500'
            : isActive
              ? 'bg-[#125FE2]/[0.06] border-[#125FE2]/30 text-[#125FE2] font-medium focus:ring-[#125FE2]/20 focus:border-[#125FE2]'
              : 'bg-white border-[#E5E9F0] text-slate-700 hover:bg-slate-50 focus:ring-[#125FE2]/20 focus:border-[#125FE2]'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        <span className={`flex-1 truncate flex items-center gap-2 ${isActive ? '' : 'text-slate-400'}`}>
          <CalendarIcon size={16} className={`flex-shrink-0 ${hasError ? 'text-rose-400' : isActive ? 'text-[#125FE2]' : 'text-slate-400'}`} />
          <span>{displayText}</span>
        </span>
        {isActive ? (
          <span
            role="button"
            tabIndex={disabled ? -1 : 0}
            onClick={handleClear}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleClear(e);
              }
            }}
            className="flex-shrink-0 p-0.5 rounded-full hover:bg-[#125FE2]/10 text-[#125FE2] transition-colors cursor-pointer inline-flex items-center justify-center"
          >
            <X size={14} strokeWidth={2.5} />
          </span>
        ) : (
          <ChevronDown size={16} className={`flex-shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''} text-slate-400`} />
        )}
      </button>
      {dropdown}
    </div>
  );
};

export default StyledDateFilter;
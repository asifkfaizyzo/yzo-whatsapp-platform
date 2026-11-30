// admin-web/src/components/common/StyledDateFilter.jsx
import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, X, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const StyledDateFilter = ({ label, date, setDate, formatLabel }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(new Date());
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
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const handleDateClick = (day) => {
    const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    const offset = newDate.getTimezoneOffset();
    const adjustedDate = new Date(newDate.getTime() - offset * 60 * 1000);
    setDate(adjustedDate.toISOString().split('T')[0]);
    setIsOpen(false);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    setDate('');
    setIsOpen(false);
  };

  const changeMonth = (offset) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + offset, 1));
  };

  const handleYearChange = (year) => {
    const y = parseInt(year, 10);
    if (Number.isNaN(y)) return;
    setCurrentMonth(new Date(y, currentMonth.getMonth(), 1));
  };

  const renderCalendar = () => {
    const totalDays = daysInMonth(currentMonth);
    const startDay = firstDayOfMonth(currentMonth);
    const days = [];
    for (let i = 0; i < startDay; i++) {
      days.push(<div key={`empty-${i}`} className="h-8" />);
    }
    for (let i = 1; i <= totalDays; i++) {
      const tempDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), i);
      const isSelected =
        date &&
        parseInt(date.split('-')[2], 10) === i &&
        parseInt(date.split('-')[1], 10) === currentMonth.getMonth() + 1 &&
        parseInt(date.split('-')[0], 10) === currentMonth.getFullYear();
      const isToday = new Date().toDateString() === tempDate.toDateString();
      days.push(
        <button
          key={i}
          type="button"
          onClick={() => handleDateClick(i)}
          className={`h-8 w-8 rounded-full text-xs font-medium flex items-center justify-center transition-all ${
            isSelected
              ? 'bg-[#125FE2] text-white shadow-md'
              : 'text-slate-700 hover:bg-[#125FE2]/[0.08] hover:text-[#125FE2]'
          } ${!isSelected && isToday ? 'border border-[#125FE2] text-[#125FE2] font-bold' : ''}`}
        >
          {i}
        </button>
      );
    }
    return days;
  };

  const isActive = Boolean(date);
  const displayText =
    (formatLabel && formatLabel(date)) || (isActive ? formatDateDisplay(date) : 'Select Date');

  const getPositionStyle = () => {
    if (!dropdownPosition) return {};
    if (positionAbove) {
      return { bottom: dropdownPosition.bottom, left: dropdownPosition.left };
    }
    return { top: dropdownPosition.top, left: dropdownPosition.left };
  };

  const currentYear = currentMonth.getFullYear();
  const startYear = 1900;
  const endYear = new Date().getFullYear() + 1;
  const yearOptions = [];
  for (let y = endYear; y >= startYear; y--) yearOptions.push(y);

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
                onClick={() => {
                  const today = new Date();
                  const offset = today.getTimezoneOffset();
                  const adjustedDate = new Date(today.getTime() - offset * 60 * 1000);
                  setDate(adjustedDate.toISOString().split('T')[0]);
                  setCurrentMonth(today);
                  setIsOpen(false);
                }}
                className="text-xs text-[#125FE2] hover:text-[#1054C7] font-medium"
              >
                Today
              </button>
              {date && (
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
        onClick={handleToggle}
        className={`w-full h-10 px-3 border rounded-lg text-sm text-left flex items-center justify-between gap-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2] transition-all duration-200 ${
          isActive
            ? 'bg-[#125FE2]/[0.06] border-[#125FE2]/30 text-[#125FE2] font-medium'
            : 'bg-white border-[#E5E9F0] text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className={`flex-1 truncate flex items-center gap-2 ${isActive ? '' : 'text-slate-400'}`}>
          <CalendarIcon size={16} className={`flex-shrink-0 ${isActive ? 'text-[#125FE2]' : 'text-slate-400'}`} />
          <span>{displayText}</span>
        </span>
        {isActive ? (
          <span
            role="button"
            tabIndex={0}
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
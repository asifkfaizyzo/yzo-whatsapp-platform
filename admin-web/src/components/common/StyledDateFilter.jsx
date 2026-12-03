// admin-web/src/components/common/StyledDateFilter.jsx (do not remove this comment)
import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, X, ChevronDown, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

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

const to12Hour = (time24) => {
  if (!time24 || typeof time24 !== 'string') {
    return { hour: '11', minute: '59', period: 'PM' };
  }
  const parts = time24.split(':');
  let h = parseInt(parts[0], 10);
  const m = parts[1] ? String(parseInt(parts[1], 10)).padStart(2, '0') : '00';
  if (Number.isNaN(h)) return { hour: '11', minute: '59', period: 'PM' };
  const period = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return { hour: String(h).padStart(2, '0'), minute: m, period };
};

const to24Hour = (hour12, minute, period) => {
  let h = parseInt(hour12, 10);
  if (Number.isNaN(h)) h = 12;
  if (period === 'PM' && h < 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  const m = String(parseInt(minute, 10) || 0).padStart(2, '0');
  return `${String(h).padStart(2, '0')}:${m}`;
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
  enableTime = false,
  defaultTime = '23:59',
}) => {
  const parsedDateTime = useMemo(() => {
    if (!date) return { dateStr: '', timeStr: '' };
    const str = String(date);
    if (str.includes('T')) {
      const [d, t] = str.split('T');
      return { dateStr: d.slice(0, 10), timeStr: (t || '').slice(0, 5) };
    }
    return { dateStr: str.slice(0, 10), timeStr: '' };
  }, [date]);

  const normalizedDate = parsedDateTime.dateStr;
  const normalizedMinDate = minDate ? String(minDate).slice(0, 10) : '';
  const normalizedMaxDate = maxDate ? String(maxDate).slice(0, 10) : '';
  const minTimeStr = minDate && String(minDate).includes('T') ? String(minDate).split('T')[1].slice(0, 5) : '';

  const todayYear = new Date().getFullYear();
  const startYear = minYear ?? 1900;
  const endYear = maxYear ?? todayYear + 10;

  const [isOpen, setIsOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState(null);
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);

  const [currentMonth, setCurrentMonth] = useState(() => {
    const parsed = parseYearMonthDay(normalizedDate);
    if (parsed && parsed.y >= startYear && parsed.y <= endYear) {
      return new Date(parsed.y, parsed.m - 1, 1);
    }
    return new Date();
  });

  const [timeState, setTimeState] = useState(() => {
    const initialTime = parsedDateTime.timeStr || defaultTime;
    return to12Hour(initialTime);
  });

  useEffect(() => {
    if (parsedDateTime.timeStr) {
      setTimeState(to12Hour(parsedDateTime.timeStr));
    }
  }, [parsedDateTime.timeStr]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const DROPDOWN_WIDTH = 296;
    const DROPDOWN_HEIGHT = enableTime ? 395 : 325;
    const MARGIN = 6;

    const spaceBelow = viewportHeight - rect.bottom - MARGIN;
    const spaceAbove = rect.top - MARGIN;
    const openUpward = spaceBelow < DROPDOWN_HEIGHT && spaceAbove > spaceBelow;

    const clampedLeft = Math.min(rect.left, viewportWidth - DROPDOWN_WIDTH - 12);
    const finalLeft = Math.max(12, clampedLeft);

    setDropdownPosition({
      width: DROPDOWN_WIDTH,
      left: finalLeft,
      openUpward,
      ...(openUpward
        ? { bottom: viewportHeight - rect.top + MARGIN, top: 'auto' }
        : { top: rect.bottom + MARGIN, bottom: 'auto' }),
    });
  }, [enableTime]);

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

  const daysInMonth = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1).getDay();

  const formatDateDisplay = (dateString, timeString) => {
    if (!dateString) return null;
    const parsed = parseYearMonthDay(dateString);
    if (!parsed) return dateString;

    const formattedDate = new Date(parsed.y, parsed.m - 1, parsed.d).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    if (enableTime && timeString) {
      const { hour, minute, period } = to12Hour(timeString);
      return `${formattedDate}, ${parseInt(hour, 10)}:${minute} ${period}`;
    }
    return formattedDate;
  };

  const isDateDisabled = (dateStr) => {
    if (normalizedMinDate && dateStr < normalizedMinDate) return true;
    if (normalizedMaxDate && dateStr > normalizedMaxDate) return true;
    return false;
  };

  const emitDateTime = (dateStr, hour12, minute, period) => {
    let time24 = to24Hour(hour12, minute, period);
    if (normalizedMinDate && dateStr === normalizedMinDate && minTimeStr) {
      if (time24 < minTimeStr) {
        time24 = minTimeStr;
        setTimeState(to12Hour(minTimeStr));
      }
    }
    setDate(`${dateStr}T${time24}`);
  };

  const handleDateClick = (day) => {
    if (disabled) return;
    const y = currentMonth.getFullYear();
    const m = currentMonth.getMonth() + 1;
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isDateDisabled(dateStr)) return;

    if (!enableTime) {
      setDate(dateStr);
      setIsOpen(false);
    } else {
      emitDateTime(dateStr, timeState.hour, timeState.minute, timeState.period);
    }
  };

  const handleTimeChange = (field, val) => {
    const nextTimeState = { ...timeState, [field]: val };
    setTimeState(nextTimeState);

    const baseDate = normalizedDate || new Date().toLocaleDateString('en-CA');
    if (!isDateDisabled(baseDate)) {
      emitDateTime(baseDate, nextTimeState.hour, nextTimeState.minute, nextTimeState.period);
    }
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
    (formatLabel && formatLabel(date)) ||
    (isActive ? formatDateDisplay(normalizedDate, parsedDateTime.timeStr) : placeholder);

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
            className="fixed z-[9999] p-3.5 w-[296px] bg-white border border-slate-200/90 rounded-xl shadow-[0_14px_34px_-6px_rgba(15,23,42,0.14),0_4px_12px_-2px_rgba(15,23,42,0.06)] flex flex-col"
            style={{
              top: dropdownPosition.openUpward ? 'auto' : dropdownPosition.top,
              bottom: dropdownPosition.openUpward ? dropdownPosition.bottom : 'auto',
              left: dropdownPosition.left,
            }}
          >
            {/* Header: Months & Years */}
            <div className="flex items-center justify-between mb-2.5 gap-1.5">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => changeMonth(-12)}
                  className="px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition"
                  title="Previous Year"
                >
                  «
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  className="p-1 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-900 transition"
                  title="Previous Month"
                >
                  <ChevronLeft size={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-800">
                  {currentMonth.toLocaleDateString('en-US', { month: 'short' })}
                </span>
                <select
                  value={currentYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="text-xs font-semibold border border-slate-200 rounded-md px-1.5 py-0.5 bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#125FE2]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  className="p-1 hover:bg-slate-100 rounded-full text-slate-500 hover:text-slate-900 transition"
                  title="Next Month"
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(12)}
                  className="px-1 py-0.5 text-xs text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded transition"
                  title="Next Year"
                >
                  »
                </button>
              </div>
            </div>

            {/* Days Header */}
            <div className="grid grid-cols-7 mb-1 text-center">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                <span key={day} className="text-[11px] font-bold text-slate-400">
                  {day}
                </span>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-y-0.5 justify-items-center">
              {renderCalendar()}
            </div>

            {/* Optional Time Picker Row */}
            {enableTime && (
              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                  <Clock size={13} className="text-slate-400 shrink-0" />
                  <span>Time</span>
                </div>
                <div className="flex items-center gap-1">
                  <select
                    value={timeState.hour}
                    onChange={(e) => handleTimeChange('hour', e.target.value)}
                    className="text-xs font-semibold border border-slate-200 rounded-md px-1 py-0.5 bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#125FE2]"
                  >
                    {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  <span className="text-slate-400 font-bold">:</span>
                  <select
                    value={timeState.minute}
                    onChange={(e) => handleTimeChange('minute', e.target.value)}
                    className="text-xs font-semibold border border-slate-200 rounded-md px-1 py-0.5 bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#125FE2]"
                  >
                    {Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0')).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <div className="inline-flex rounded-md border border-slate-200 p-0.5 bg-slate-100/80 ml-0.5">
                    {['AM', 'PM'].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handleTimeChange('period', p)}
                        className={`px-1.5 py-0.5 text-[10px] font-bold rounded ${
                          timeState.period === p
                            ? 'bg-white text-[#125FE2] shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Actions */}
            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                disabled={isTodayDisabled}
                onClick={() => {
                  if (isTodayDisabled) return;
                  const today = new Date();
                  const todayStr = today.toLocaleDateString('en-CA');
                  setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                  if (!enableTime) {
                    setDate(todayStr);
                    setIsOpen(false);
                  } else {
                    emitDateTime(todayStr, timeState.hour, timeState.minute, timeState.period);
                  }
                }}
                className={`text-xs font-semibold ${
                  isTodayDisabled
                    ? 'text-slate-300 cursor-not-allowed'
                    : 'text-[#125FE2] hover:text-[#1054C7]'
                }`}
              >
                Today
              </button>

              <div className="flex items-center gap-2">
                {normalizedDate && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="text-xs text-slate-400 hover:text-rose-600 font-semibold"
                  >
                    Clear
                  </button>
                )}
                {enableTime && (
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="px-2.5 py-1 bg-[#125FE2] hover:bg-[#0f4fc0] text-white text-xs font-bold rounded-lg shadow-xs transition-colors"
                  >
                    Done
                  </button>
                )}
              </div>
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
          <CalendarIcon
            size={16}
            className={`flex-shrink-0 ${hasError ? 'text-rose-400' : isActive ? 'text-[#125FE2]' : 'text-slate-400'}`}
          />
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
          <ChevronDown
            size={16}
            className={`flex-shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-[#125FE2]' : 'text-slate-400'
            }`}
          />
        )}
      </button>
      {dropdown}
    </div>
  );
};

export default StyledDateFilter;
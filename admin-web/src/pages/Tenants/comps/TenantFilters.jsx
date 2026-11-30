// admin-web/src/pages/Tenants/comps/TenantFilters.jsx (do not remove this comment)
import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  SlidersHorizontal,
  X,
  RotateCcw,
  ChevronDown,
} from 'lucide-react';
import StyledSelect from '../../../components/common/StyledSelect';
import StyledDateFilter from '../../../components/common/StyledDateFilter';
import {
  ACCOUNT_FILTER_OPTIONS,
  SUBSCRIPTION_FILTER_OPTIONS,
  ONBOARDING_FILTER_OPTIONS,
  AUTOPAY_FILTER_OPTIONS,
} from '../tenant.constants';

// Helper to resolve human-readable label from option arrays
const getOptionLabel = (options = [], value) => {
  if (!value) return '';
  const match = options.find((opt) =>
    typeof opt === 'object' ? String(opt.value) === String(value) : String(opt) === String(value)
  );
  if (!match) return value;
  return typeof match === 'object' ? match.label : match;
};

const TenantFilters = ({
  searchText,
  onSearchChange,
  filters,
  onFilterChange,
  onClearFilters,
  activeFiltersCount = 0,
  hasActiveFilters = false,
}) => {
  const [showFilters, setShowFilters] = useState(false);
  const searchInputRef = useRef(null);

  // Press "/" to focus search input quickly, "Escape" to blur
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Build active filter pills so admins can see & remove individual filters at a glance
  const activeFilterChips = [
    filters?.account && {
      key: 'account',
      category: 'Account',
      label: getOptionLabel(ACCOUNT_FILTER_OPTIONS, filters.account),
    },
    filters?.subscription && {
      key: 'subscription',
      category: 'Subscription',
      label: getOptionLabel(SUBSCRIPTION_FILTER_OPTIONS, filters.subscription),
    },
    filters?.onboarding && {
      key: 'onboarding',
      category: 'Onboarding',
      label: getOptionLabel(ONBOARDING_FILTER_OPTIONS, filters.onboarding),
    },
    filters?.autopay && {
      key: 'autopay',
      category: 'AutoPay',
      label: getOptionLabel(AUTOPAY_FILTER_OPTIONS, filters.autopay),
    },
    filters?.expiringWithinDays && {
      key: 'expiringWithinDays',
      category: 'Expiring',
      label: `Within ${filters.expiringWithinDays} days`,
    },
    filters?.createdFrom && {
      key: 'createdFrom',
      category: 'From',
      label: filters.createdFrom,
    },
    filters?.createdTo && {
      key: 'createdTo',
      category: 'To',
      label: filters.createdTo,
    },
  ].filter(Boolean);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-2.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.05)]">
      {/* Primary Search & Actions Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Search Input with Focus-Aware Icon */}
        <div className="group relative flex-1 min-w-[240px]">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#125FE2] transition-colors pointer-events-none"
          />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search by organization name, @username, email, or phone..."
            value={searchText}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full h-9 pl-9 pr-14 border border-slate-200/90 rounded-xl text-xs bg-slate-50/70 hover:bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#125FE2]/10 focus:border-[#125FE2] transition-all"
          />

          {searchText ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              title="Clear search"
            >
              <X size={13} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-400 bg-white border border-slate-200/90 rounded-md shadow-2xs absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              /
            </kbd>
          )}
        </div>

        {/* Animated Reset Button */}
        <AnimatePresence>
          {hasActiveFilters && (
            <motion.button
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.15 }}
              type="button"
              onClick={onClearFilters}
              className="h-9 px-3 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50/70 hover:bg-rose-100/80 border border-rose-200/80 transition-colors flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </motion.button>
          )}
        </AnimatePresence>

        {/* Filter Drawer Toggle Button */}
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          className={`px-3.5 h-9 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all relative shrink-0 border ${
            showFilters
              ? 'bg-[#125FE2] text-white border-[#125FE2] shadow-sm'
              : activeFiltersCount > 0
              ? 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/30 hover:bg-[#125FE2]/15'
              : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50 hover:border-slate-300'
          }`}
        >
          <SlidersHorizontal size={14} />
          <span>Filters</span>

          {activeFiltersCount > 0 && (
            <span
              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none tnum transition-colors ${
                showFilters
                  ? 'bg-white text-[#125FE2]'
                  : 'bg-[#125FE2] text-white'
              }`}
            >
              {activeFiltersCount}
            </span>
          )}

          <ChevronDown
            size={13}
            className={`transition-transform duration-200 ${
              showFilters ? 'rotate-180 text-white/90' : 'text-slate-400'
            }`}
          />
        </motion.button>
      </div>

      {/* Active Filter Chips Strip (Shows applied filters so user can remove any 1-by-1) */}
      <AnimatePresence>
        {activeFilterChips.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="flex items-center gap-1.5 flex-wrap pt-2.5 mt-2.5 border-t border-slate-100"
          >
            <span className="text-[11px] font-medium text-slate-400 mr-1">
              Active:
            </span>
            {activeFilterChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-lg text-[11px] font-medium bg-[#125FE2]/[0.08] text-[#125FE2] border border-[#125FE2]/20"
              >
                <span className="text-slate-500 font-normal">{chip.category}:</span>
                <span className="font-semibold">{chip.label}</span>
                <button
                  type="button"
                  onClick={() => onFilterChange(chip.key, '')}
                  className="p-0.5 rounded-md hover:bg-[#125FE2]/15 text-[#125FE2] transition-colors"
                  title={`Remove ${chip.category} filter`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Collapsible Filter Controls (Dropdown-Safe Animation) */}
      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="mt-2.5 p-3 bg-[#F8FAFC] rounded-xl border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3"
          >
            <StyledSelect
              label="Account Status"
              value={filters.account}
              onChange={(val) => onFilterChange('account', val)}
              options={ACCOUNT_FILTER_OPTIONS}
              placeholder="All Account Status"
            />

            <StyledSelect
              label="Subscription State"
              value={filters.subscription}
              onChange={(val) => onFilterChange('subscription', val)}
              options={SUBSCRIPTION_FILTER_OPTIONS}
              placeholder="All Subscriptions"
            />

            <StyledSelect
              label="Onboarding Stage"
              value={filters.onboarding}
              onChange={(val) => onFilterChange('onboarding', val)}
              options={ONBOARDING_FILTER_OPTIONS}
              placeholder="All Onboarding"
            />

            <StyledSelect
              label="AutoPay Status"
              value={filters.autopay}
              onChange={(val) => onFilterChange('autopay', val)}
              options={AUTOPAY_FILTER_OPTIONS}
              placeholder="All AutoPay"
            />

            <StyledDateFilter
              label="Created From"
              date={filters.createdFrom}
              setDate={(val) => onFilterChange('createdFrom', val)}
            />

            <StyledDateFilter
              label="Created To"
              date={filters.createdTo}
              setDate={(val) => onFilterChange('createdTo', val)}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TenantFilters;
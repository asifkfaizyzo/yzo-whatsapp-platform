// admin-web/src/pages/SubscriptionPlans/modals/AddOnsCatalogModal.jsx (do not remove this comment)
import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faPlus,
  faSearch,
  faBoxesStacked,
  faRotate,
  faBolt,
  faCheckCircle,
  faLayerGroup,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';
import StyledSelect from '../../../components/common/StyledSelect';
import AddOnCard from '../comps/AddOnCard';

export default function AddOnsCatalogModal({
  isOpen,
  onClose,
  addOns = [],
  filteredAddOns = [],
  metrics = {},
  loading = false,
  searchQuery,
  setSearchQuery,
  typeFilter,
  setTypeFilter,
  statusFilter,
  setStatusFilter,
  planFilter,
  setPlanFilter,
  availablePlans = [],
  onOpenCreate,
  onEdit,
  onToggleStatus,
  onDelete,
  actionLoadingId = null,
}) {
  if (!isOpen) return null;

  // Plan select options
  const planOptions = [
    { value: 'ALL', label: 'All Plans (Storefront)' },
    ...availablePlans.map((p) => ({ value: p.id, label: p.name })),
  ];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          role="dialog"
          aria-modal="true"
          className="relative flex flex-col w-full max-w-6xl max-h-[92vh] rounded-2xl bg-[#F8FAFC] shadow-2xl border border-slate-200/80 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 sm:px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF2FE] text-[#125FE2] shadow-xs">
                <FontAwesomeIcon icon={faBoxesStacked} className="text-lg" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  Add-Ons & Top-Up Packs Catalog
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage discrete consumable top-ups and recurring feature add-ons linked to subscription plans
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenCreate}
                className="btn-primary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-2 shadow-xs transition-colors"
              >
                <FontAwesomeIcon icon={faPlus} className="text-xs" />
                <span>Create Add-On</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-hidden"
              >
                <FontAwesomeIcon icon={faTimes} className="text-sm" />
              </button>
            </div>
          </div>

          {/* Metrics Banner */}
          <div className="grid grid-cols-2 gap-3 border-b border-slate-200/80 bg-white p-4 sm:grid-cols-4 sm:px-6">
            <div className="flex flex-col justify-between rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 sm:p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  Total Catalog
                </span>
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EBF2FE] text-[#125FE2] text-xs">
                  <FontAwesomeIcon icon={faBoxesStacked} />
                </div>
              </div>
              <p className="mt-2 text-xl font-bold text-slate-900 tnum">
                {metrics.totalCount || 0}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 sm:p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  Active Storefront
                </span>
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 text-xs">
                  <FontAwesomeIcon icon={faCheckCircle} />
                </div>
              </div>
              <p className="mt-2 text-xl font-bold text-emerald-600 tnum">
                {metrics.activeCount || 0}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 sm:p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  Recurring Add-Ons
                </span>
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EBF2FE] text-[#125FE2] text-xs">
                  <FontAwesomeIcon icon={faRotate} />
                </div>
              </div>
              <p className="mt-2 text-xl font-bold text-[#125FE2] tnum">
                {metrics.recurringCount || 0}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200/70 bg-[#F8FAFC] p-3 sm:p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  One-Time Top-Ups
                </span>
                <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 text-xs">
                  <FontAwesomeIcon icon={faBolt} />
                </div>
              </div>
              <p className="mt-2 text-xl font-bold text-indigo-700 tnum">
                {metrics.oneTimeCount || 0}
              </p>
            </div>
          </div>

          {/* Filters Toolbar */}
          <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-white p-3.5 sm:p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            {/* Search Box */}
            <div className="relative flex-1 max-w-sm">
              <FontAwesomeIcon
                icon={faSearch}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search add-ons by name or description..."
                className="w-full h-9 rounded-xl border border-slate-200/80 bg-[#F8FAFC] pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#125FE2] focus:bg-white focus:outline-hidden"
              />
            </div>

            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Type Selector Pills */}
              <div className="inline-flex items-center rounded-xl bg-[#F4F7FB] p-1 border border-slate-200/70 text-xs">
                {[
                  { id: 'ALL', label: 'All Types' },
                  { id: 'RECURRING', label: 'Recurring' },
                  { id: 'ONE_TIME_TOPUP', label: 'One-Time' },
                ].map((tab) => {
                  const isActive = typeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTypeFilter(tab.id)}
                      className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                        isActive ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="addOnTypePill"
                          className="absolute inset-0 rounded-lg bg-[#125FE2] shadow-xs"
                          transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Status Selector Pills */}
              <div className="inline-flex items-center rounded-xl bg-[#F4F7FB] p-1 border border-slate-200/70 text-xs">
                {[
                  { id: 'ALL', label: 'All Status' },
                  { id: 'ACTIVE', label: 'Active' },
                  { id: 'INACTIVE', label: 'Inactive' },
                ].map((tab) => {
                  const isActive = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 ${
                        isActive ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="addOnStatusPill"
                          className="absolute inset-0 rounded-lg bg-[#125FE2] shadow-xs"
                          transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Plan Filter Dropdown */}
              <div className="w-full sm:w-52">
                <StyledSelect
                  options={planOptions}
                  value={planFilter}
                  onChange={(option) => {
                    const val = typeof option === 'object' && option !== null ? (option.value ?? option.target?.value) : option;
                    setPlanFilter(val);
                  }}
                  placeholder="Filter by Plan"
                  highlightActive={false}
                />
              </div>
            </div>
          </div>

          {/* Scrollable Add-Ons Grid */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F8FAFC]">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <FontAwesomeIcon icon={faSpinner} spin className="text-3xl text-[#125FE2]" />
                <p className="mt-3 text-xs font-medium text-slate-500">Loading add-on catalog...</p>
              </div>
            ) : filteredAddOns.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EBF2FE] text-[#125FE2]">
                  <FontAwesomeIcon icon={faLayerGroup} className="text-xl" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">No Add-Ons Found</h3>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  {searchQuery || typeFilter !== 'ALL' || statusFilter !== 'ALL' || planFilter !== 'ALL'
                    ? 'No add-ons match the current filter criteria. Try resetting filters or search query.'
                    : 'Get started by creating your first recurring add-on or one-time top-up pack.'}
                </p>
                {addOns.length === 0 ? (
                  <button
                    type="button"
                    onClick={onOpenCreate}
                    className="btn-primary mt-4 h-9 px-4 text-xs rounded-xl inline-flex items-center gap-2"
                  >
                    <FontAwesomeIcon icon={faPlus} className="text-xs" />
                    <span>Create First Add-On</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setTypeFilter('ALL');
                      setStatusFilter('ALL');
                      setPlanFilter('ALL');
                    }}
                    className="mt-4 text-xs font-semibold text-[#125FE2] hover:underline"
                  >
                    Clear all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredAddOns.map((addOn) => (
                  <AddOnCard
                    key={addOn.id}
                    addOn={addOn}
                    onEdit={onEdit}
                    onToggleStatus={onToggleStatus}
                    onDelete={onDelete}
                    isLoading={actionLoadingId === addOn.id}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-between border-t border-slate-200/80 bg-white px-5 sm:px-6 py-3.5">
            <p className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-900 tnum">{filteredAddOns.length}</span> of{' '}
              <span className="font-semibold text-slate-900 tnum">{addOns.length}</span> catalog items
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-8 px-4 text-xs rounded-xl"
            >
              Close
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
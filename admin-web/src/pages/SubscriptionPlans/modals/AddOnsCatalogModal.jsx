// admin-web/src/pages/SubscriptionPlans/modals/AddOnsCatalogModal.jsx (do not remove this comment)
import React from 'react';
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex flex-col w-full max-w-6xl max-h-[92vh] rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF2FE] text-[#125FE2]">
              <FontAwesomeIcon icon={faBoxesStacked} className="text-lg" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                Add-Ons & Top-Up Packs Catalog
              </h2>
              <p className="text-xs text-gray-500">
                Manage discrete consumable top-ups and recurring feature add-ons linked to subscription plans
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-[#125FE2] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E40AF] focus:outline-hidden"
            >
              <FontAwesomeIcon icon={faPlus} />
              <span>Create Add-On</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 focus:outline-hidden"
            >
              <FontAwesomeIcon icon={faTimes} className="text-sm" />
            </button>
          </div>
        </div>

        {/* Metrics Banner */}
        <div className="grid grid-cols-2 gap-3 border-b border-gray-200 bg-slate-50/70 p-4 sm:grid-cols-4 sm:px-6">
          <div className="rounded-xl border border-[#BFDBFE]/60 bg-[#EBF2FE]/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-[#1E40AF] uppercase">
                Total Catalog
              </span>
              <FontAwesomeIcon icon={faBoxesStacked} className="text-xs text-[#125FE2]" />
            </div>
            <p className="mt-1 text-xl font-bold text-gray-900">
              {metrics.totalCount || 0}
            </p>
          </div>

          <div className="rounded-xl border border-[#BFDBFE]/60 bg-[#EBF2FE]/40 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-[#1E40AF] uppercase">
                Active Storefront
              </span>
              <FontAwesomeIcon icon={faCheckCircle} className="text-xs text-[#125FE2]" />
            </div>
            <p className="mt-1 text-xl font-bold text-[#125FE2]">
              {metrics.activeCount || 0}
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-blue-800 uppercase">
                Recurring Add-Ons
              </span>
              <FontAwesomeIcon icon={faRotate} className="text-xs text-[#125FE2]" />
            </div>
            <p className="mt-1 text-xl font-bold text-blue-900">
              {metrics.recurringCount || 0}
            </p>
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-indigo-800 uppercase">
                One-Time Top-Ups
              </span>
              <FontAwesomeIcon icon={faBolt} className="text-xs text-indigo-600" />
            </div>
            <p className="mt-1 text-xl font-bold text-indigo-900">
              {metrics.oneTimeCount || 0}
            </p>
          </div>
        </div>

        {/* Filters Toolbar */}
        <div className="flex flex-col gap-3 border-b border-gray-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {/* Search Box */}
          <div className="relative flex-1 max-w-sm">
            <FontAwesomeIcon
              icon={faSearch}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search add-ons by name or description..."
              className="w-full rounded-xl border border-gray-200 bg-gray-50/60 pl-9 pr-3 py-1.5 text-xs text-gray-900 transition placeholder:text-gray-400 focus:border-[#125FE2] focus:bg-white focus:outline-hidden"
            />
          </div>

          {/* Filter Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Type Selector Pills */}
            <div className="flex items-center rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setTypeFilter('ALL')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  typeFilter === 'ALL'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                All Types
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('RECURRING')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  typeFilter === 'RECURRING'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Recurring
              </button>
              <button
                type="button"
                onClick={() => setTypeFilter('ONE_TIME_TOPUP')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  typeFilter === 'ONE_TIME_TOPUP'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                One-Time
              </button>
            </div>

            {/* Status Selector Pills */}
            <div className="flex items-center rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  statusFilter === 'ALL'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                All Status
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ACTIVE')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  statusFilter === 'ACTIVE'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('INACTIVE')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  statusFilter === 'INACTIVE'
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : 'text-gray-500 hover:text-gray-900'
                }`}
              >
                Inactive
              </button>
            </div>

            {/* Plan Filter Dropdown */}
            <div className="w-48">
              <StyledSelect
                options={planOptions}
                value={planFilter}
                onChange={(option) => {
                  const val = typeof option === 'object' && option !== null ? (option.value ?? option.target?.value) : option;
                  setPlanFilter(val);
                }}
                placeholder="Filter by Plan"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Add-Ons Grid */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <FontAwesomeIcon icon={faSpinner} spin className="text-3xl text-[#125FE2]" />
              <p className="mt-3 text-xs font-medium text-gray-500">Loading add-on catalog...</p>
            </div>
          ) : filteredAddOns.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EBF2FE] text-[#125FE2]">
                <FontAwesomeIcon icon={faLayerGroup} className="text-2xl" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-gray-900">No Add-Ons Found</h3>
              <p className="mt-1 max-w-sm text-xs text-gray-500">
                {searchQuery || typeFilter !== 'ALL' || statusFilter !== 'ALL' || planFilter !== 'ALL'
                  ? 'No add-ons match the current filter criteria. Try resetting filters or search query.'
                  : 'Get started by creating your first recurring add-on or one-time top-up pack.'}
              </p>
              {addOns.length === 0 ? (
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#125FE2] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E40AF]"
                >
                  <FontAwesomeIcon icon={faPlus} />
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
        <div className="flex items-center justify-between border-t border-gray-200 bg-white px-6 py-3.5">
          <p className="text-xs text-gray-500">
            Showing <span className="font-semibold text-gray-900">{filteredAddOns.length}</span> of{' '}
            <span className="font-semibold text-gray-900">{addOns.length}</span> catalog items
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-300 bg-white px-4 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50 focus:outline-hidden"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
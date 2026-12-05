// admin-web/src/pages/SubscriptionPlans/SubscriptionPlansPage.jsx (do not remove this comment)
import React, { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faPlus,
  faSearch,
  faUpDown,
  faThLarge,
  faList,
  faExclamationCircle,
  faCheckCircle,
  faTrash,
  faArchive,
  faTimes,
  faSyncAlt,
  faUndo,
  faLayerGroup,
  faChartLine,
  faTag,
  faEye,
} from "@fortawesome/free-solid-svg-icons";
import { usePlans } from "./hooks/usePlans";
import { PlanStatsCards } from "./comps/PlanStatsCards";
import { PlanCard } from "./comps/PlanCard";
import { PlanRow } from "./comps/PlanRow";
import { ReorderPlansModal } from "./comps/ReorderPlansModal";
import { PlanFormModal } from "./modals/PlanFormModal";
import { useAddOns } from "./hooks/useAddOns";
import AddOnsCatalogModal from "./modals/AddOnsCatalogModal";
import AddOnFormModal from "./modals/AddOnFormModal";
import StyledSelect from "../../components/common/StyledSelect";
import { faBoxesStacked } from "@fortawesome/free-solid-svg-icons";

// StyledSelect renders its `icon` prop as <Icon size={15} className="..." />.
// These adapters let it render FontAwesome icons without changing StyledSelect.
const makeSelectIcon = (icon) => {
  const SelectIcon = ({ size = 15, className = "" }) => (
    <FontAwesomeIcon
      icon={icon}
      className={className}
      style={{ fontSize: size }}
    />
  );
  return SelectIcon;
};

const StatusSelectIcon = makeSelectIcon(faChartLine);
const PlanTypeSelectIcon = makeSelectIcon(faTag);
const VisibilitySelectIcon = makeSelectIcon(faEye);

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "ACTIVE", label: "Active Only" },
  { value: "INACTIVE", label: "Deprecated Only" },
  { value: "ARCHIVED", label: "Archived Only" },
];

// "PROMO" is a UI-only option: usePlans sends it as isPromo=true (promo is a flag, not a plan type).
const PLAN_TYPE_OPTIONS = [
  { value: "", label: "All Plan Types" },
  { value: "REGULAR", label: "Regular Plans" },
  { value: "CUSTOM", label: "Custom (admin-assigned)" },
  { value: "PROMO", label: "Promotional" },
];

const VISIBILITY_OPTIONS = [
  { value: "", label: "All Visibility" },
  { value: "PUBLIC", label: "Public" },
  { value: "HIDDEN", label: "Hidden" },
];

const EMPTY_FILTERS = { search: "", status: "", planType: "", visibility: "" };

export const SubscriptionPlansPage = () => {
  const {
    plans,
    registry,
    loading,
    actionLoading,
    error,
    filters,
    setFilters,
    // Modal states
    isFormModalOpen,
    editingPlan,
    isReorderModalOpen,
    setIsReorderModalOpen,
    deletingPlan,
    setDeletingPlan,
    // Action handlers
    fetchPlans,
    handleCreatePlan,
    handleUpdatePlan,
    handleToggleStatus,
    handleDeletePlan,
    handleReorderPlans,
    openCreateModal,
    openEditModal,
    openCloneModal,
    closeFormModal,
    archivingPlan,
    openArchiveModal,
    closeArchiveModal,
    handleArchivePlan,
  } = usePlans();

  // Add-Ons catalog hook
  const {
    addOns,
    filteredAddOns,
    metrics: addOnMetrics,
    loading: addOnsLoading,
    searchQuery: addOnSearch,
    setSearchQuery: setAddOnSearch,
    typeFilter: addOnTypeFilter,
    setTypeFilter: setAddOnTypeFilter,
    statusFilter: addOnStatusFilter,
    setStatusFilter: setAddOnStatusFilter,
    planFilter: addOnPlanFilter,
    setPlanFilter: setAddOnPlanFilter,
    isCatalogOpen: isAddOnCatalogOpen,
    openCatalog: openAddOnCatalog,
    closeCatalog: closeAddOnCatalog,
    isFormOpen: isAddOnFormOpen,
    openCreateModal: openCreateAddOnModal,
    openEditModal: openEditAddOnModal,
    closeFormModal: closeAddOnFormModal,
    editingAddOn,
    isSubmitting: isAddOnSubmitting,
    actionLoadingId: addOnActionLoadingId,
    handleSaveAddOn,
    handleToggleStatus: handleToggleAddOnStatus,
    handleDeleteAddOn,
  } = useAddOns();

  const [archiveReason, setArchiveReason] = useState("");
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'table'
  const [toast, setToast] = useState(null); // { type: 'success' | 'error', message }
  const [activeQuickStat, setActiveQuickStat] = useState("ALL");

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  // Interactive KPI card quick filtering
  const handleStatClick = (statKey) => {
    setActiveQuickStat(statKey);
    switch (statKey) {
      case "ALL":
        setFilters({ ...EMPTY_FILTERS });
        break;
      case "ACTIVE":
        setFilters((prev) => ({
          ...prev,
          status: "ACTIVE",
          planType: "",
          visibility: "",
        }));
        break;
      case "CUSTOM":
        setFilters((prev) => ({
          ...prev,
          status: "",
          planType: "CUSTOM",
          visibility: "",
        }));
        break;
      default:
        break;
    }
  };

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.planType || filters.visibility,
  );

  const activeFiltersCount = [
    filters.search,
    filters.status,
    filters.planType,
    filters.visibility,
  ].filter(Boolean).length;

  const handleClearFilters = () => {
    setActiveQuickStat("ALL");
    setFilters({ ...EMPTY_FILTERS });
  };

  // Create or Update Form submission
  const handleSavePlan = async (validatedData) => {
    let result;
    if (editingPlan) {
      result = await handleUpdatePlan(editingPlan.id, validatedData);
    } else {
      result = await handleCreatePlan(validatedData);
    }

    if (result.success) {
      showToast("success", result.message);
    } else {
      showToast("error", result.message);
    }
  };

  // Toggle status handler
  const onToggleStatus = async (id) => {
    const result = await handleToggleStatus(id);
    if (result.success) {
      showToast("success", result.message);
    } else {
      showToast("error", result.message);
    }
  };

  // Delete plan handler
  const confirmDelete = async () => {
    if (!deletingPlan) return;
    const result = await handleDeletePlan(deletingPlan.id);
    if (result.success) {
      showToast("success", result.message);
    } else {
      showToast("error", result.message);
    }
  };

  // Reorder plans handler
  const onSaveReorder = async (orderedIds) => {
    const result = await handleReorderPlans(orderedIds);
    if (result.success) {
      showToast("success", result.message);
    } else {
      showToast("error", result.message);
    }
  };

  return (
    <div className="flex flex-col min-h-full bg-[#F4F7FB]">
      {/* Top Header Bar (Sticky & Edge-to-Edge) */}
      <div className="sticky top-0 z-20 bg-[#F4F7FB] border-b border-slate-200/60 px-2 sm:px-4 lg:px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#125FE2] to-[#0B43A6] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(18,95,226,0.35)] shrink-0">
            <FontAwesomeIcon icon={faLayerGroup} className="text-lg" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                Subscription Plans
              </h1>
              {!loading && (
                <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20 rounded-full tabular-nums">
                  {plans.length} {plans.length === 1 ? "plan" : "plans"}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Manage dynamic entitlement plans, pricing cycles, and tenant
              visibility.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={fetchPlans}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-lg transition-all shadow-2xs disabled:opacity-50"
            title="Refresh plans"
          >
            <FontAwesomeIcon
              icon={faSyncAlt}
              className={`text-[14px] ${
                loading ? "animate-spin text-[#125FE2]" : "text-slate-400"
              }`}
            />
            <span className="hidden sm:inline">Sync</span>
          </button>

          {/* Add-On Catalog Button */}
          <button
            type="button"
            onClick={openAddOnCatalog}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-[#125FE2] bg-[#EBF2FE] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg transition-all shadow-2xs"
            title="Browse and manage Add-Ons & Top-Up packs"
          >
            <FontAwesomeIcon icon={faBoxesStacked} className="text-[14px]" />
            <span>Add-On Catalog</span>
            {addOns.length > 0 && (
              <span className="px-1.5 py-0.2 bg-[#125FE2] text-white rounded-full text-[10px] font-bold tabular-nums">
                {addOns.length}
              </span>
            )}
          </button>

          {/* Wrapper span carries the tooltip because disabled buttons don't always show their own */}
          <span
            className="inline-flex"
            title={hasActiveFilters ? "Clear filters to reorder" : undefined}
          >
            <button
              type="button"
              onClick={() => setIsReorderModalOpen(true)}
              disabled={loading || plans.length < 2 || hasActiveFilters}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-lg transition-all shadow-2xs disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={faUpDown}
                className="text-[14px] text-slate-400"
              />
              <span>Reorder Plans</span>
            </button>
          </span>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-semibold text-white bg-gradient-to-b from-[#1A68EC] to-[#125FE2] hover:from-[#125FE2] hover:to-[#0E4FC3] rounded-lg transition-all shadow-[0_3px_10px_-2px_rgba(18,95,226,0.45)] hover:shadow-[0_6px_16px_-3px_rgba(18,95,226,0.55)] active:scale-[0.99]"
          >
            <FontAwesomeIcon icon={faPlus} className="text-[14px]" />
            <span>Create New Plan</span>
          </button>
        </div>
      </div>

      {/* Page Content Body (Padded) */}
      <div className="flex flex-col gap-4 px-2 sm:px-4 lg:px-4 py-3 flex-1">
        {/* Interactive KPI Cards */}
        <div className="shrink-0">
          <PlanStatsCards
            plans={plans}
            loading={loading}
            activeStat={activeQuickStat}
            onStatClick={handleStatClick}
          />
        </div>

        {/* Search, Filters & View Switcher Toolbar */}
        <div className="shrink-0 bg-white rounded-xl border border-slate-200/85 px-3.5 py-2.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.04)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <FontAwesomeIcon
              icon={faSearch}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-[14px]"
            />
            <input
              type="text"
              placeholder="Search plans by name, code, or description..."
              value={filters.search}
              onChange={(e) => {
                setActiveQuickStat(null);
                setFilters((prev) => ({ ...prev, search: e.target.value }));
              }}
              className="w-full pl-9 pr-8 h-9 text-xs font-medium text-slate-800 placeholder:text-slate-400 bg-[#F8FAFC] focus:bg-white border border-slate-200/90 rounded-lg focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
            />
            {filters.search && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, search: "" }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded"
              >
                <FontAwesomeIcon icon={faTimes} className="text-[14px]" />
              </button>
            )}
          </div>

          {/* Right Controls: Dropdowns + Reset + Recessed View Toggle */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="w-44">
              <StyledSelect
                icon={StatusSelectIcon}
                value={filters.status}
                onChange={(val) => {
                  setActiveQuickStat(null);
                  setFilters((prev) => ({ ...prev, status: val }));
                }}
                options={STATUS_OPTIONS}
                placeholder="All Statuses"
                highlightActive
              />
            </div>

            <div className="w-52">
              <StyledSelect
                icon={PlanTypeSelectIcon}
                value={filters.planType}
                onChange={(val) => {
                  setActiveQuickStat(null);
                  setFilters((prev) => ({ ...prev, planType: val }));
                }}
                options={PLAN_TYPE_OPTIONS}
                placeholder="All Plan Types"
                highlightActive
              />
            </div>

            <div className="w-44">
              <StyledSelect
                icon={VisibilitySelectIcon}
                value={filters.visibility}
                onChange={(val) => {
                  setActiveQuickStat(null);
                  setFilters((prev) => ({ ...prev, visibility: val }));
                }}
                options={VISIBILITY_OPTIONS}
                placeholder="All Visibility"
                highlightActive
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50/80 hover:bg-rose-100/80 border border-rose-200/70 rounded-lg transition-colors"
              >
                <FontAwesomeIcon icon={faUndo} className="text-[14px]" />
                <span>Reset</span>
                <span className="px-1.5 py-0.2 bg-rose-600 text-white rounded-full text-[10px] font-bold">
                  {activeFiltersCount}
                </span>
              </button>
            )}

            {/* Recessed View Mode Switcher */}
            <div className="p-1 bg-[#F4F7FB] border border-slate-200/80 rounded-lg flex items-center gap-1 ml-auto sm:ml-1">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                  viewMode === "grid"
                    ? "bg-[#125FE2] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                }`}
                title="Grid View"
              >
                <FontAwesomeIcon icon={faThLarge} className="text-[14px]" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                  viewMode === "table"
                    ? "bg-[#125FE2] text-white shadow-xs"
                    : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
                }`}
                title="Table View"
              >
                <FontAwesomeIcon icon={faList} className="text-[14px]" />
                <span className="hidden sm:inline">Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* Toast Notification Banner */}
        {toast && (
          <div
            className={`shrink-0 flex items-center justify-between px-4 py-2.5 rounded-xl text-xs border shadow-sm transition-all ${
              toast.type === "error"
                ? "bg-rose-50/95 border-rose-200 text-rose-800"
                : "bg-emerald-50/95 border-emerald-200 text-emerald-800"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === "error" ? (
                <FontAwesomeIcon
                  icon={faExclamationCircle}
                  className="text-base shrink-0 text-rose-600"
                />
              ) : (
                <FontAwesomeIcon
                  icon={faCheckCircle}
                  className="text-base shrink-0 text-emerald-600"
                />
              )}
              <span className="font-semibold">{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-black/5 transition-colors"
            >
              <FontAwesomeIcon icon={faTimes} className="text-[14px]" />
            </button>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col">
          {loading ? (
            <div className="flex-1 min-h-[360px] bg-white border border-slate-200/85 rounded-xl flex flex-col items-center justify-center p-12 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
              <div className="w-11 h-11 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 flex items-center justify-center mb-3">
                <FontAwesomeIcon
                  icon={faSyncAlt}
                  className="text-lg text-[#125FE2] animate-spin"
                />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Loading subscription plans...
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Fetching pricing tiers and entitlement configurations
              </p>
            </div>
          ) : error ? (
            <div className="flex-1 min-h-[360px] bg-white border border-rose-200 rounded-xl flex flex-col items-center justify-center p-12 text-center shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
              <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200/80 flex items-center justify-center text-rose-600 mb-3">
                <FontAwesomeIcon
                  icon={faExclamationCircle}
                  className="text-xl"
                />
              </div>
              <p className="text-sm font-bold text-slate-900">{error}</p>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                We encountered an issue while loading your subscription plans.
              </p>
              <button
                type="button"
                onClick={fetchPlans}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors shadow-xs"
              >
                <FontAwesomeIcon icon={faSyncAlt} className="text-[14px]" />
                <span>Try Again</span>
              </button>
            </div>
          ) : plans.length === 0 ? (
            <div className="flex-1 min-h-[360px] bg-white border border-slate-200/85 rounded-xl flex flex-col items-center justify-center p-12 text-center shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
              <div className="w-12 h-12 bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] rounded-xl flex items-center justify-center mb-3">
                <FontAwesomeIcon icon={faLayerGroup} className="text-xl" />
              </div>
              <h3 className="text-base font-bold text-slate-900">
                {hasActiveFilters
                  ? "No matching subscription plans"
                  : "No subscription plans found"}
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm">
                {hasActiveFilters
                  ? "No plans matched your active search or filter criteria. Try resetting your filters."
                  : "Get started by creating your first subscription plan with customized entitlement limits."}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors"
                >
                  <FontAwesomeIcon icon={faUndo} className="text-[14px]" />
                  <span>Clear Filters</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#125FE2] hover:bg-[#0E4FC3] rounded-lg shadow-sm transition-colors"
                >
                  <FontAwesomeIcon icon={faPlus} className="text-[14px]" />
                  <span>Create Plan</span>
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="pr-1 pb-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {plans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    onEdit={openEditModal}
                    onToggleStatus={onToggleStatus}
                    onArchive={openArchiveModal}
                    onDelete={setDeletingPlan}
                    onClone={openCloneModal}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200/85 overflow-x-auto shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F8FAFC] border-b border-slate-200/85">
                  <tr className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="px-5 py-3">Plan Name</th>
                    <th className="px-5 py-3">Visibility</th>
                    <th className="px-5 py-3">Monthly Price</th>
                    <th className="px-5 py-3">Trial</th>
                    <th className="px-5 py-3">Subscribers</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plans.map((plan) => (
                    <PlanRow
                      key={plan.id}
                      plan={plan}
                      onEdit={openEditModal}
                      onToggleStatus={onToggleStatus}
                      onArchive={openArchiveModal}
                      onDelete={setDeletingPlan}
                      onClone={openCloneModal}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Plan Form Modal (Create / Edit) */}
      <PlanFormModal
        isOpen={isFormModalOpen}
        onClose={closeFormModal}
        onSave={handleSavePlan}
        editingPlan={editingPlan}
        registry={registry}
        loading={actionLoading}
        availableAddOns={addOns}
      />

      {/* Reorder Modal */}
      <ReorderPlansModal
        isOpen={isReorderModalOpen}
        onClose={() => setIsReorderModalOpen(false)}
        plans={plans}
        onSave={onSaveReorder}
        loading={actionLoading}
      />

      {/* Archive Confirmation Modal */}
      {archivingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.2)] border border-slate-200/80 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-violet-50 border border-violet-200/80 text-violet-600 flex items-center justify-center shrink-0">
                <FontAwesomeIcon icon={faArchive} className="text-lg" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Archive Plan: {archivingPlan.name}?
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Archiving is irreversible. The plan will be permanently
                  retired and cannot be assigned or reactivated.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Reason for archiving{" "}
                <span className="text-slate-400 font-normal normal-case">
                  (Optional audit note)
                </span>
              </label>
              <input
                type="text"
                placeholder="e.g. Replaced by V2 Pricing Tier"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                className="w-full px-3.5 py-2 text-xs font-medium bg-[#F8FAFC] focus:bg-white border border-slate-200/90 rounded-xl focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeArchiveModal}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleArchivePlan(archivingPlan.id, archiveReason);
                  setArchiveReason("");
                }}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
              >
                {actionLoading ? "Archiving..." : "Confirm Archive"}
              </button>
            </div>
          </div>
        </div>
      )}

            {/* Delete Confirmation Modal */}
      {deletingPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.2)] border border-slate-200/80 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 bg-rose-50 border border-rose-200/80 text-rose-600 rounded-xl flex items-center justify-center shrink-0">
                <FontAwesomeIcon icon={faTrash} className="text-lg" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Delete Plan?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to permanently delete{" "}
                  <strong className="text-slate-800">
                    {deletingPlan.name}
                  </strong>
                  ?
                </p>
              </div>
            </div>


            {deletingPlan.activeSubscribers > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs font-medium leading-relaxed">
                Warning: This plan has{" "}
                <strong>{deletingPlan.activeSubscribers}</strong> active
                subscriber(s). The backend will block deletion. Deactivate it
                instead.
              </div>
            )}


            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingPlan(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-200/90 hover:bg-slate-50 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add-Ons Catalog Modal */}
      <AddOnsCatalogModal
        isOpen={isAddOnCatalogOpen}
        onClose={closeAddOnCatalog}
        addOns={addOns}
        filteredAddOns={filteredAddOns}
        metrics={addOnMetrics}
        loading={addOnsLoading}
        searchQuery={addOnSearch}
        setSearchQuery={setAddOnSearch}
        typeFilter={addOnTypeFilter}
        setTypeFilter={setAddOnTypeFilter}
        statusFilter={addOnStatusFilter}
        setStatusFilter={setAddOnStatusFilter}
        planFilter={addOnPlanFilter}
        setPlanFilter={setAddOnPlanFilter}
        availablePlans={plans}
        onOpenCreate={openCreateAddOnModal}
        onEdit={openEditAddOnModal}
        onToggleStatus={handleToggleAddOnStatus}
        onDelete={handleDeleteAddOn}
        actionLoadingId={addOnActionLoadingId}
      />

      {/* Add-On Create / Edit Wizard Modal */}
      <AddOnFormModal
        isOpen={isAddOnFormOpen}
        onClose={closeAddOnFormModal}
        onSave={handleSaveAddOn}
        editingAddOn={editingAddOn}
        availablePlans={plans}
        loading={isAddOnSubmitting}
      />
    </div>
  );
};

export default SubscriptionPlansPage;

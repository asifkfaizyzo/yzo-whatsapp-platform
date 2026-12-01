// admin-web/src/pages/SubscriptionPlans/SubscriptionPlansPage.jsx (do not remove this comment)
import React, { useState } from "react";
import {
  Plus,
  Search,
  Filter,
  ArrowUpDown,
  Grid,
  List,
  AlertCircle,
  Trash2,
  X,
  RefreshCw,
} from "lucide-react";
import { usePlans } from "./hooks/usePlans";
import { PlanStatsCards } from "./comps/PlanStatsCards";
import { PlanCard } from "./comps/PlanCard";
import { PlanRow } from "./comps/PlanRow";
import { ReorderPlansModal } from "./comps/ReorderPlansModal";
import { PlanFormModal } from "./modals/PlanFormModal";

export const SubscriptionPlansPage = () => {
  const {
    plans,
    registry,
    loading,
    registryLoading,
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

  const [archiveReason, setArchiveReason] = useState("");

  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'table'
  const [toast, setToast] = useState(null); // { type: 'success' | 'error', message }

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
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
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between shadow-sm transition-all ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{toast.message}</span>
          </div>
          <button
            onClick={() => setToast(null)}
            className="p-1 rounded-lg hover:bg-black/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">
            Subscription Plans
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Manage dynamic entitlement plans, pricing cycles, and tenant
            visibility
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsReorderModalOpen(true)}
            className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <ArrowUpDown className="w-4 h-4 text-gray-500" />
            <span>Reorder Plans</span>
          </button>

          <button
            onClick={openCreateModal}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Plan</span>
          </button>
        </div>
      </div>

      {/* Quick Metric Stats Cards */}
      <PlanStatsCards plans={plans} />

      {/* Filters & View Switcher Bar */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Search Bar */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search plans by name..."
            value={filters.search}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, search: e.target.value }))
            }
            className="w-full pl-9 pr-4 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-gray-50/50"
          />
        </div>

        {/* Dropdown Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-gray-400" />
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, status: e.target.value }))
              }
              className="px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-xl bg-gray-50/50 focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Deprecated Only</option>
              <option value="ARCHIVED">Archived Only</option>
            </select>
          </div>

          <select
            value={filters.planType}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, planType: e.target.value }))
            }
            className="px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-xl bg-gray-50/50 focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Types</option>
            <option value="REGULAR">Regular</option>
            <option value="CUSTOM">Custom Tenant</option>
            <option value="PROMO">Promo</option>
          </select>

          <button
            onClick={fetchPlans}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
            title="Refresh list"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? "animate-spin text-blue-600" : ""}`}
            />
          </button>

          {/* View Mode Toggle */}
          <div className="border-l border-gray-200 pl-3 flex items-center gap-1">
            <button
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-blue-50 text-blue-600"
                  : "text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              }`}
              title="Grid View"
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "table"
                  ? "bg-blue-50 text-blue-600"
                  : "text-gray-400 hover:text-gray-600 hover:bg-gray-100"
              }`}
              title="Table View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="py-20 text-center bg-white border border-gray-200 rounded-2xl">
          <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-2" />
          <p className="text-xs text-gray-500 font-medium">
            Loading subscription plans...
          </p>
        </div>
      ) : error ? (
        <div className="p-8 text-center bg-white border border-red-200 rounded-2xl text-red-600">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-red-500" />
          <p className="text-sm font-bold">{error}</p>
          <button
            onClick={fetchPlans}
            className="mt-4 px-4 py-2 text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 rounded-xl transition-colors"
          >
            Try Again
          </button>
        </div>
      ) : plans.length === 0 ? (
        <div className="py-16 text-center bg-white border border-gray-200 rounded-2xl p-6">
          <div className="w-12 h-12 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-3">
            <Plus className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-gray-900">
            No subscription plans found
          </h3>
          <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
            Get started by creating your first subscription plan with customized
            entitlement limits.
          </p>
          <button
            onClick={openCreateModal}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create Plan</span>
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              onEdit={openEditModal}
              onToggleStatus={handleToggleStatus}
              onArchive={openArchiveModal}
              onDelete={setDeletingPlan}
              onClone={openCloneModal}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/70 border-b border-gray-200 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="px-6 py-3">Plan Name</th>
                  <th className="px-6 py-3">Visibility</th>
                  <th className="px-6 py-3">Monthly Price</th>
                  <th className="px-6 py-3">Trial</th>
                  <th className="px-6 py-3">Subscribers</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {plans.map((plan) => (
                  <PlanRow
                    key={plan.id}
                    plan={plan}
                    onEdit={openEditModal}
                    onToggleStatus={handleToggleStatus}
                    onArchive={openArchiveModal}
                    onDelete={setDeletingPlan}
                    onClone={openCloneModal}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Plan Form Modal (Create / Edit) */}
      <PlanFormModal
        isOpen={isFormModalOpen}
        onClose={closeFormModal}
        onSave={handleSavePlan}
        editingPlan={editingPlan}
        registry={registry}
        loading={actionLoading}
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
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100">
            <h3 className="text-lg font-bold text-gray-900 mb-1">Archive Plan: {archivingPlan.name}?</h3>
            <p className="text-xs text-gray-500 mb-4">
              Archiving is irreversible. The plan will be permanently retired and cannot be assigned or reactivated.
            </p>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Reason for archiving <span className="text-gray-400 font-normal">(Optional audit note)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Replaced by V2 Pricing Tier"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={closeArchiveModal}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleArchivePlan(archivingPlan.id, archiveReason);
                  setArchiveReason('');
                }}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-sm transition-colors disabled:opacity-50"
              >
                {actionLoading ? 'Archiving...' : 'Confirm Archive'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingPlan && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-3 bg-red-50 rounded-xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Delete Plan?
                </h3>
                <p className="text-xs text-gray-500">
                  Are you sure you want to delete{" "}
                  <strong>{deletingPlan.name}</strong>?
                </p>
              </div>
            </div>

            {deletingPlan.activeSubscribers > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs font-medium">
                Warning: This plan has {deletingPlan.activeSubscribers} active
                subscriber(s). The backend will block deletion. Deactivate it
                instead.
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setDeletingPlan(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl shadow-sm transition-colors disabled:opacity-50"
              >
                {actionLoading ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubscriptionPlansPage;

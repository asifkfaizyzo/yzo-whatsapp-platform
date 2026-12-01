// admin-web/src/pages/Tenants/TenantsPage.jsx (do not remove this comment)
import React, { useState } from 'react';
import { Plus, RotateCw, AlertCircle, CheckCircle2, X, Building2 } from 'lucide-react';
import { useTenants } from './hooks/useTenants';
import TenantStatsStrip from './comps/TenantStatsStrip';
import TenantFilters from './comps/TenantFilters';
import TenantsTable from './comps/TenantsTable';
import {
  CreateTenantModal,
  EditTenantModal,
  BlockReasonModal,
  DeleteTenantModal,
  TenantDetailModal,
} from './comps/modals';

export default function TenantsPage() {
  const {
    tenants,
    pagination,
    currentPage,
    setCurrentPage,
    rowsPerPage,
    loading,
    error,
    stats,
    statsLoading,
    searchText,
    setSearchText,
    filters,
    updateFilter,
    clearFilters,
    activeFiltersCount,
    hasActiveFilters,
    sortConfig,
    handleSortChange,
    selectedTenant,
    detailLoading,
    isDetailOpen,
    openTenantDetail,
    closeTenantDetail,
    toast,
    dismissToast,
    refreshAll,
    handleUnblockTenant,
    handleForceLogout,
    handleRevealTempPassword,
    handleRegenerateTempPassword,
    handleToggleAgentStatus,
  } = useTenants();

  // Modal target states
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState(null);
  const [blockingTenant, setBlockingTenant] = useState(null);
  const [deletingTenant, setDeletingTenant] = useState(null);
  const [activeQuickStat, setActiveQuickStat] = useState('ALL');

  // Handle clicking on stat cards to apply quick filters
  const handleStatClick = (statKey) => {
    setActiveQuickStat(statKey);
    switch (statKey) {
      case 'ALL':
        clearFilters();
        break;
      case 'ACTIVE':
        clearFilters();
        updateFilter('subscription', 'ACTIVE');
        break;
      case 'EXPIRING':
        clearFilters();
        updateFilter('expiringWithinDays', '7');
        break;
      case 'ATTENTION':
        clearFilters();
        updateFilter('account', 'BLOCKED');
        break;
      default:
        break;
    }
  };

  const handleResetAll = () => {
    setActiveQuickStat('ALL');
    clearFilters();
  };

    return (
    <div className="flex flex-col min-h-full bg-[#F4F7FB]">
      {/* Top Header Bar (Sticky & Edge-to-Edge) */}
      <div className="sticky top-0 z-20 bg-[#F4F7FB] border-b border-slate-200/60 px-2 sm:px-4 lg:px-4 py-3 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#125FE2] to-[#0B43A6] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(18,95,226,0.35)] shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
                Tenants Management
              </h1>
              {!loading && (
                <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20 rounded-full tnum">
                  {pagination.total ?? 0} total
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              Manage client workspaces, subscription entitlements, account security, and agent seats.
            </p>
          </div>
        </div>

                <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={refreshAll}
            disabled={loading || statsLoading}
            className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200/90 rounded-lg transition-all shadow-2xs disabled:opacity-50"
            title="Refresh tenant data"
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${
                loading || statsLoading ? 'animate-spin text-[#125FE2]' : 'text-slate-400'
              }`}
            />
            <span className="hidden sm:inline">Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 h-9 text-xs font-semibold text-white bg-gradient-to-b from-[#1A68EC] to-[#125FE2] hover:from-[#125FE2] hover:to-[#0E4FC3] rounded-lg transition-all shadow-[0_3px_10px_-2px_rgba(18,95,226,0.45)] hover:shadow-[0_6px_16px_-3px_rgba(18,95,226,0.55)] active:scale-[0.99]"
          >
            <Plus className="w-4 h-4 stroke-[2.2]" />
            <span>Create Tenant</span>
          </button>
        </div>
      </div>


      {/* Page Content Body (Padded) */}
      <div className="flex flex-col gap-4 px-2 sm:px-4 lg:px-4 py-3 flex-1">
        {/* Interactive KPI Cards */}
      <div className="shrink-0">
        <TenantStatsStrip
          stats={stats}
          loading={statsLoading}
          activeStat={activeQuickStat}
          onStatClick={handleStatClick}
        />
      </div>

      {/* Search & Filter Toolbar */}
      <div className="shrink-0">
        <TenantFilters
          searchText={searchText}
          onSearchChange={setSearchText}
          filters={filters}
          onFilterChange={(key, val) => {
            setActiveQuickStat(null);
            updateFilter(key, val);
          }}
          onClearFilters={handleResetAll}
          activeFiltersCount={activeFiltersCount}
          hasActiveFilters={hasActiveFilters}
        />
      </div>

      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`shrink-0 flex items-center justify-between px-4 py-2.5 rounded-xl text-xs border shadow-sm transition-all ${
            toast.type === 'error'
              ? 'bg-rose-50/95 border-rose-200 text-rose-800'
              : 'bg-emerald-50/95 border-emerald-200 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            <div>
              <span className="font-semibold">{toast.title}</span>
              {toast.message && <span className="ml-1.5 opacity-90">{toast.message}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissToast}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-black/5 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Server Error Banner */}
      {error && !toast && (
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs bg-rose-50 border border-rose-200 text-rose-700 shadow-2xs">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Elevated Table Container */}
      <div className="bg-white rounded-xl border border-slate-200/85 flex flex-col shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]">
        <TenantsTable
          tenants={tenants}
          loading={loading}
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          rowsPerPage={rowsPerPage}
          totalItems={pagination.total}
          sortConfig={sortConfig}
          onSortChange={handleSortChange}
          onRowClick={openTenantDetail}
          onEdit={(tenant) => setEditingTenant(tenant)}
          onForceLogout={(tenant) => handleForceLogout(tenant.id)}
          onBlock={(tenant) => setBlockingTenant(tenant)}
          onUnblock={(tenant) => handleUnblockTenant(tenant.id)}
          onDelete={(tenant) => setDeletingTenant(tenant)}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleResetAll}
        />
      </div>
      </div>


      {/* Modals */}
      <CreateTenantModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onTenantCreated={(newTenant) => {
          refreshAll();
          if (newTenant) {
            openTenantDetail(newTenant);
          }
        }}
      />

      <EditTenantModal
        isOpen={!!editingTenant}
        tenant={editingTenant}
        onClose={() => setEditingTenant(null)}
        onTenantUpdated={() => {
          refreshAll();
          setEditingTenant(null);
        }}
      />

      <BlockReasonModal
        isOpen={!!blockingTenant}
        tenant={blockingTenant}
        onClose={() => setBlockingTenant(null)}
        onBlocked={() => {
          refreshAll();
          setBlockingTenant(null);
        }}
      />

      <DeleteTenantModal
        isOpen={!!deletingTenant}
        tenant={deletingTenant}
        onClose={() => setDeletingTenant(null)}
        onDeleted={() => {
          refreshAll();
          setDeletingTenant(null);
        }}
      />

      <TenantDetailModal
        isOpen={isDetailOpen}
        tenant={selectedTenant}
        loading={detailLoading}
        onClose={closeTenantDetail}
        onEdit={(tenant) => {
          closeTenantDetail();
          setEditingTenant(tenant);
        }}
        onBlock={(tenant) => {
          closeTenantDetail();
          setBlockingTenant(tenant);
        }}
        onUnblock={async (id) => {
          await handleUnblockTenant(id);
        }}
        onDelete={(tenant) => {
          closeTenantDetail();
          setDeletingTenant(tenant);
        }}
        onForceLogout={handleForceLogout}
        onRevealTempPassword={handleRevealTempPassword}
        onRegenerateTempPassword={handleRegenerateTempPassword}
        onToggleAgentStatus={handleToggleAgentStatus}
      />
    </div>
  );
}
// admin-web/src/pages/Tenants/hooks/useTenants.js (do not remove this comment)
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import useDynamicRowCount from '../../../hooks/useDynamicRowCount';
import {
  fetchTenants,
  getTenantStats,
  getTenantById,
  createTenant,
  updateTenant,
  blockTenant,
  unblockTenant,
  deleteTenant,
  revealTempPassword,
  regenerateTempPassword,
  forceLogoutTenant,
  deactivateUser,
  reactivateUser,
} from '../../../api/tenants';

const INITIAL_FILTERS = {
  account: '',
  subscription: '',
  onboarding: '',
  autopay: '',
  createdFrom: '',
  createdTo: '',
  expiringWithinDays: '',
  neverLoggedIn: false,
};

export const useTenants = () => {
  const rowsPerPage = useDynamicRowCount();

  // Pagination & Sort
  const [currentPage, setCurrentPage] = useState(1);
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [sortConfig, setSortConfig] = useState({
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  // Server Data
  const [tenants, setTenants] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: rowsPerPage,
    total: 0,
    totalPages: 1,
  });
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selected Tenant & Modals
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isBlockOpen, setIsBlockOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  // Lightweight Toast State
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((type, title, message = '') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ type, title, message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  // Debounce search text
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Reset to page 1 when filters, search, or sort change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, filters, sortConfig, rowsPerPage]);

  // Active filter count
  const activeFiltersCount = useMemo(() => {
    return Object.entries(filters).filter(([, val]) => Boolean(val)).length;
  }, [filters]);

  const hasActiveFilters = useMemo(() => {
    return activeFiltersCount > 0 || searchText.trim().length > 0;
  }, [activeFiltersCount, searchText]);

  // Load Tenant List
  const loadTenants = useCallback(async () => {
    setLoading(true);
    setError(null);

    const res = await fetchTenants({
      page: currentPage,
      limit: rowsPerPage,
      search: debouncedSearch || undefined,
      account: filters.account || undefined,
      subscription: filters.subscription || undefined,
      onboarding: filters.onboarding || undefined,
      autopay: filters.autopay || undefined,
      createdFrom: filters.createdFrom || undefined,
      createdTo: filters.createdTo || undefined,
      expiringWithinDays: filters.expiringWithinDays || undefined,
      neverLoggedIn: filters.neverLoggedIn ? 'true' : undefined,
      sortBy: sortConfig.sortBy,
      sortOrder: sortConfig.sortOrder,
    });

    if (res.success && res.data) {
      setTenants(res.data.items || []);
      setPagination(
        res.data.pagination || {
          page: currentPage,
          limit: rowsPerPage,
          total: 0,
          totalPages: 1,
        }
      );
    } else {
      setError(res.message || 'Failed to load organizations');
      setTenants([]);
    }

    setLoading(false);
  }, [currentPage, rowsPerPage, debouncedSearch, filters, sortConfig]);

  // Load Stats
  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    const res = await getTenantStats();
    if (res.success && res.data) {
      setStats(res.data);
    }
    setStatsLoading(false);
  }, []);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadTenants(), loadStats()]);
  }, [loadTenants, loadStats]);

  // Filter & Sort Helpers
  const updateFilter = useCallback((key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const clearFilters = useCallback(() => {
    setSearchText('');
    setDebouncedSearch('');
    setFilters(INITIAL_FILTERS);
  }, []);

  const handleSortChange = useCallback((sortByField) => {
    setSortConfig((prev) => ({
      sortBy: sortByField,
      sortOrder: prev.sortBy === sortByField && prev.sortOrder === 'asc' ? 'desc' : 'asc',
    }));
  }, []);

  // Detail Fetch & Modal Helpers
  const reloadSelectedTenant = useCallback(async (tenantId) => {
    const id = tenantId || selectedTenant?.id;
    if (!id) return null;
    setDetailLoading(true);
    const res = await getTenantById(id);
    setDetailLoading(false);
    if (res.success && res.data) {
      setSelectedTenant(res.data);
      return res.data;
    }
    return null;
  }, [selectedTenant?.id]);

  const openTenantDetail = useCallback(async (tenantOrId) => {
    const id = typeof tenantOrId === 'string' ? tenantOrId : tenantOrId?.id;
    if (!id) return;

    if (typeof tenantOrId === 'object') {
      setSelectedTenant(tenantOrId);
    }
    setIsDetailOpen(true);
    setDetailLoading(true);

    const res = await getTenantById(id);
    setDetailLoading(false);
    if (res.success && res.data) {
      setSelectedTenant(res.data);
    } else {
      showToast('error', 'Failed to load details', res.message);
    }
  }, [showToast]);

  const closeTenantDetail = useCallback(() => {
    setIsDetailOpen(false);
  }, []);

  // Write Action Handlers
  const handleCreateTenant = useCallback(async (payload) => {
    const res = await createTenant(payload);
    if (res.success) {
      showToast('success', 'Organization Created', res.message || 'New organization created.');
      await refreshAll();
    } else {
      showToast('error', 'Creation Failed', res.message);
    }
    return res;
  }, [refreshAll, showToast]);

  const handleUpdateTenant = useCallback(async (id, payload) => {
    const res = await updateTenant(id, payload);
    if (res.success) {
      showToast('success', 'Profile Updated', res.message || 'Organization profile saved.');
      await refreshAll();
      if (selectedTenant?.id === id) {
        await reloadSelectedTenant(id);
      }
    } else {
      showToast('error', 'Update Failed', res.message);
    }
    return res;
  }, [refreshAll, reloadSelectedTenant, selectedTenant?.id, showToast]);

  const handleBlockTenant = useCallback(async (id, reason) => {
    const res = await blockTenant(id, reason);
    if (res.success) {
      showToast('success', 'Organization Blocked', res.message || 'Access has been blocked.');
      await refreshAll();
      if (selectedTenant?.id === id) {
        await reloadSelectedTenant(id);
      }
    } else {
      showToast('error', 'Block Failed', res.message);
    }
    return res;
  }, [refreshAll, reloadSelectedTenant, selectedTenant?.id, showToast]);

  const handleUnblockTenant = useCallback(async (id) => {
    const res = await unblockTenant(id);
    if (res.success) {
      showToast('success', 'Organization Unblocked', res.message || 'Access has been restored.');
      await refreshAll();
      if (selectedTenant?.id === id) {
        await reloadSelectedTenant(id);
      }
    } else {
      showToast('error', 'Unblock Failed', res.message);
    }
    return res;
  }, [refreshAll, reloadSelectedTenant, selectedTenant?.id, showToast]);

  const handleDeleteTenant = useCallback(async (id, confirmName) => {
    const res = await deleteTenant(id, confirmName);
    if (res.success) {
      showToast('success', 'Organization Deleted', res.message || 'Delete request completed.');
      setIsDeleteOpen(false);
      setIsDetailOpen(false);
      setSelectedTenant(null);
      await refreshAll();
    } else {
      showToast('error', 'Delete Failed', res.message);
    }
    return res;
  }, [refreshAll, showToast]);

  const handleForceLogout = useCallback(async (id, payload = {}) => {
    const res = await forceLogoutTenant(id, payload);
    if (res.success) {
      showToast('success', 'Sessions Revoked', res.message || 'Active sessions have been signed out.');
    } else {
      showToast('error', 'Force Sign Out Failed', res.message);
    }
    return res;
  }, [showToast]);

  const handleRevealTempPassword = useCallback(async (id) => {
    const res = await revealTempPassword(id);
    if (!res.success) {
      showToast('error', 'Reveal Failed', res.message);
    }
    return res;
  }, [showToast]);

  const handleRegenerateTempPassword = useCallback(async (id, payload) => {
    const res = await regenerateTempPassword(id, payload);
    if (res.success) {
      showToast('success', 'Password Regenerated', res.message || 'New temporary password generated.');
      if (selectedTenant?.id === id) {
        await reloadSelectedTenant(id);
      }
    } else {
      showToast('error', 'Regeneration Failed', res.message);
    }
    return res;
  }, [reloadSelectedTenant, selectedTenant?.id, showToast]);

  const handleToggleAgentStatus = useCallback(async (userId, isCurrentlyActive) => {
    const res = isCurrentlyActive
      ? await deactivateUser(userId)
      : await reactivateUser(userId);

    if (res.success) {
      showToast(
        'success',
        isCurrentlyActive ? 'Agent Deactivated' : 'Agent Reactivated',
        res.message
      );
      if (selectedTenant?.id) {
        await reloadSelectedTenant(selectedTenant.id);
      }
      await loadTenants();
    } else {
      showToast('error', 'Agent Update Failed', res.message);
    }
    return res;
  }, [loadTenants, reloadSelectedTenant, selectedTenant?.id, showToast]);

  return {
    // Table & Pagination State
    tenants,
    pagination,
    currentPage,
    setCurrentPage,
    rowsPerPage,
    loading,
    error,

    // Stats State
    stats,
    statsLoading,

    // Search, Filter & Sort State
    searchText,
    setSearchText,
    filters,
    updateFilter,
    clearFilters,
    activeFiltersCount,
    hasActiveFilters,
    sortConfig,
    handleSortChange,

    // Detail & Modal State
    selectedTenant,
    setSelectedTenant,
    detailLoading,
    isDetailOpen,
    openTenantDetail,
    closeTenantDetail,
    reloadSelectedTenant,
    isCreateOpen,
    setIsCreateOpen,
    isEditOpen,
    setIsEditOpen,
    isBlockOpen,
    setIsBlockOpen,
    isDeleteOpen,
    setIsDeleteOpen,

    // Toast
    toast,
    showToast,
    dismissToast,

    // Actions
    refreshAll,
    handleCreateTenant,
    handleUpdateTenant,
    handleBlockTenant,
    handleUnblockTenant,
    handleDeleteTenant,
    handleForceLogout,
    handleRevealTempPassword,
    handleRegenerateTempPassword,
    handleToggleAgentStatus,
  };
};

export default useTenants;
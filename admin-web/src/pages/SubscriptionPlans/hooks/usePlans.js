// admin-web/src/pages/SubscriptionPlans/hooks/usePlans.js (do not remove this comment)
import { useState, useEffect, useCallback } from 'react';
import {
  getRegistry,
  getPlans,
  createPlan,
  updatePlan,
  togglePlanStatus,
  reorderPlans,
  deletePlan,
} from '../../../api/plan';

export const usePlans = () => {
  const [plans, setPlans] = useState([]);
  const [registry, setRegistry] = useState(null);

  const [loading, setLoading] = useState(true);
  const [registryLoading, setRegistryLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filters state
  const [filters, setFilters] = useState({
    status: '',
    planType: '',
    visibility: '',
    search: '',
  });

  // Modal UI state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [isReorderModalOpen, setIsReorderModalOpen] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(null);

  // Load entitlement registry metadata on mount
  const fetchRegistry = useCallback(async () => {
    try {
      setRegistryLoading(true);
      const res = await getRegistry();
      if (res?.success) {
        setRegistry(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch entitlement registry:', err);
      setError(err?.response?.data?.message || 'Failed to load entitlement registry metadata.');
    } finally {
      setRegistryLoading(false);
    }
  }, []);

  // Fetch plan list
  const fetchPlans = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const activeFilters = {};
      if (filters.status) activeFilters.status = filters.status;
      if (filters.planType) activeFilters.planType = filters.planType;
      if (filters.visibility) activeFilters.visibility = filters.visibility;
      if (filters.search) activeFilters.search = filters.search.trim();

      const res = await getPlans(activeFilters);
      if (res?.success) {
        setPlans(res.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch subscription plans:', err);
      setError(err?.response?.data?.message || 'Failed to load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchRegistry();
  }, [fetchRegistry]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  // Handle plan creation
  const handleCreatePlan = async (planData) => {
    try {
      setActionLoading(true);
      const res = await createPlan(planData);
      if (res?.success) {
        await fetchPlans();
        setIsFormModalOpen(false);
        setEditingPlan(null);
        return { success: true, message: res.message || 'Plan created successfully' };
      }
      return { success: false, message: res?.message || 'Failed to create plan' };
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error creating plan';
      return { success: false, message: msg };
    } finally {
      setActionLoading(false);
    }
  };

  // Handle plan update
  const handleUpdatePlan = async (id, planData) => {
    try {
      setActionLoading(true);
      const res = await updatePlan(id, planData);
      if (res?.success) {
        await fetchPlans();
        setIsFormModalOpen(false);
        setEditingPlan(null);
        return { success: true, message: res.message || 'Plan updated successfully', impact: res.impact };
      }
      return { success: false, message: res?.message || 'Failed to update plan' };
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error updating plan';
      return { success: false, message: msg };
    } finally {
      setActionLoading(false);
    }
  };

  // Handle toggle status
  const handleToggleStatus = async (id) => {
    try {
      setActionLoading(true);
      const res = await togglePlanStatus(id);
      if (res?.success) {
        await fetchPlans();
        return { success: true, message: res.message };
      }
      return { success: false, message: res?.message || 'Failed to toggle plan status' };
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error toggling plan status';
      return { success: false, message: msg };
    } finally {
      setActionLoading(false);
    }
  };

  // Handle plan deletion
  const handleDeletePlan = async (id) => {
    try {
      setActionLoading(true);
      const res = await deletePlan(id);
      if (res?.success) {
        await fetchPlans();
        setDeletingPlan(null);
        return { success: true, message: res.message };
      }
      return { success: false, message: res?.message || 'Failed to delete plan' };
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error deleting plan';
      return { success: false, message: msg };
    } finally {
      setActionLoading(false);
    }
  };

  // Handle plan reordering
  const handleReorderPlans = async (orderedIds) => {
    try {
      setActionLoading(true);
      const res = await reorderPlans(orderedIds);
      if (res?.success) {
        setPlans(res.data || []);
        setIsReorderModalOpen(false);
        return { success: true, message: res.message || 'Plans reordered successfully' };
      }
      return { success: false, message: res?.message || 'Failed to reorder plans' };
    } catch (err) {
      const msg = err?.response?.data?.message || 'Error reordering plans';
      return { success: false, message: msg };
    } finally {
      setActionLoading(false);
    }
  };

  // Open modal helpers
  const openCreateModal = () => {
    setEditingPlan(null);
    setIsFormModalOpen(true);
  };

  const openEditModal = (plan) => {
    setEditingPlan(plan);
    setIsFormModalOpen(true);
  };

  const closeFormModal = () => {
    setIsFormModalOpen(false);
    setEditingPlan(null);
  };

  return {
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
    // Actions
    fetchPlans,
    handleCreatePlan,
    handleUpdatePlan,
    handleToggleStatus,
    handleDeletePlan,
    handleReorderPlans,
    openCreateModal,
    openEditModal,
    closeFormModal,
  };
};
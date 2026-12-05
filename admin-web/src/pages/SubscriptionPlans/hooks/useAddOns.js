// admin-web/src/pages/SubscriptionPlans/hooks/useAddOns.js (do not remove this comment)
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useToast } from '../../../context/ToastContext';
import {
  getAddOns,
  createAddOn,
  updateAddOn,
  toggleAddOnStatus,
  reorderAddOns,
  deleteAddOn,
} from '../../../api/addon';
import { addOnSchema } from '../../../validations/superAdmin.validation';


export const useAddOns = () => {
  const { toast } = useToast();
  const [addOns, setAddOns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL'); // 'ALL' | 'RECURRING' | 'ONE_TIME_TOPUP'
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'INACTIVE'
  const [planFilter, setPlanFilter] = useState('ALL'); // 'ALL' | planId

  // Modal states
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAddOn, setEditingAddOn] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Fetch Add-Ons catalog
  const fetchAddOns = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getAddOns();
      const list = res.data?.addOns || res.addOns || (Array.isArray(res.data) ? res.data : []);
      setAddOns(list);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Failed to fetch add-ons';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAddOns();
  }, [fetchAddOns]);

  // Filtered Add-Ons list
  const filteredAddOns = useMemo(() => {
    return addOns.filter((item) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const nameMatch = item.name?.toLowerCase().includes(query);
        const descMatch = item.description?.toLowerCase().includes(query);
        if (!nameMatch && !descMatch) return false;
      }

      // 2. Type Filter
      if (typeFilter !== 'ALL' && item.type !== typeFilter) {
        return false;
      }

      // 3. Status Filter
      if (statusFilter === 'ACTIVE' && !item.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.isActive) return false;

      // 4. Plan Filter
      if (planFilter !== 'ALL') {
        const hasLinkedPlan = item.linkedPlans?.some((p) => p.id === planFilter);
        if (!hasLinkedPlan) return false;
      }

      return true;
    });
  }, [addOns, searchQuery, typeFilter, statusFilter, planFilter]);

  // Metric counters
  const metrics = useMemo(() => {
    const totalCount = addOns.length;
    const activeCount = addOns.filter((a) => a.isActive).length;
    const recurringCount = addOns.filter((a) => a.type === 'RECURRING').length;
    const oneTimeCount = addOns.filter((a) => a.type === 'ONE_TIME_TOPUP').length;
    return {
      totalCount,
      activeCount,
      recurringCount,
      oneTimeCount,
    };
  }, [addOns]);

  // Modal Open/Close handlers
  const openCatalog = useCallback(() => setIsCatalogOpen(true), []);
  const closeCatalog = useCallback(() => setIsCatalogOpen(false), []);

  const openCreateModal = useCallback(() => {
    setEditingAddOn(null);
    setIsFormOpen(true);
  }, []);

  const openEditModal = useCallback((addOn) => {
    setEditingAddOn(addOn);
    setIsFormOpen(true);
  }, []);

  const closeFormModal = useCallback(() => {
    setEditingAddOn(null);
    setIsFormOpen(false);
  }, []);

  // Form Submit handler (Create or Update)
  const handleSaveAddOn = useCallback(
    async (formData) => {
      try {
        setIsSubmitting(true);
        const isUpdate = Boolean(editingAddOn?.id);
        const isLocked = Boolean(editingAddOn?.isLocked);

        const sanitized = await addOnSchema.validate(formData, {
          isUpdate,
          isLocked,
        });

        if (isUpdate) {
          await updateAddOn(editingAddOn.id, sanitized);
          toast.success('Add-On updated successfully');
        } else {
          await createAddOn(sanitized);
          toast.success('Add-On created successfully');
        }

        closeFormModal();
        await fetchAddOns();
        return true;
      } catch (err) {
        if (err.name === 'ValidationError' && err.inner) {
          const firstError = err.inner[0]?.message || 'Please check form errors';
          toast.error(firstError);
        } else {
          const msg = err.response?.data?.message || err.message || 'Failed to save add-on';
          toast.error(msg);
        }
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [editingAddOn, closeFormModal, fetchAddOns]
  );

  // Toggle status handler
  const handleToggleStatus = useCallback(
    async (addOn) => {
      try {
        setActionLoadingId(addOn.id);
        await toggleAddOnStatus(addOn.id);
        toast.success(`Add-On ${addOn.isActive ? 'deactivated' : 'activated'} successfully`);
        await fetchAddOns();
      } catch (err) {
        const msg = err.response?.data?.message || err.message || 'Failed to toggle status';
        toast.error(msg);
      } finally {
        setActionLoadingId(null);
      }
    },
    [fetchAddOns]
  );

  // Delete handler
  const handleDeleteAddOn = useCallback(
    async (addOn) => {
      try {
        setActionLoadingId(addOn.id);
        await deleteAddOn(addOn.id);
        toast.success('Add-On deleted successfully');
        await fetchAddOns();
        return true;
      } catch (err) {
        const msg = err.response?.data?.message || err.message || 'Failed to delete add-on';
        toast.error(msg);
        return false;
      } finally {
        setActionLoadingId(null);
      }
    },
    [fetchAddOns]
  );

  // Reorder handler
  const handleReorder = useCallback(
    async (orderedIds) => {
      try {
        await reorderAddOns(orderedIds);
        toast.success('Add-On order saved');
        await fetchAddOns();
      } catch (err) {
        const msg = err.response?.data?.message || err.message || 'Failed to save order';
        toast.error(msg);
        await fetchAddOns();
      }
    },
    [fetchAddOns]
  );

  return {
    addOns,
    filteredAddOns,
    metrics,
    loading,
    error,
    searchQuery,
    setSearchQuery,
    typeFilter,
    setTypeFilter,
    statusFilter,
    setStatusFilter,
    planFilter,
    setPlanFilter,
    isCatalogOpen,
    openCatalog,
    closeCatalog,
    isFormOpen,
    openCreateModal,
    openEditModal,
    closeFormModal,
    editingAddOn,
    isSubmitting,
    actionLoadingId,
    handleSaveAddOn,
    handleToggleStatus,
    handleDeleteAddOn,
    handleReorder,
    fetchAddOns,
  };
};
// admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Check,
  AlertCircle,
  ShieldAlert,
  Sparkles,
  HelpCircle,
  Lock,
  Percent,
  Search,
  Loader2,
  Building2,
  User,
  Mail,
} from 'lucide-react';
import { planSchema } from '../../../validations/superAdmin.validation';
import {
  DEFAULT_PLAN_FORM_VALUES,
  PLAN_TYPES,
  PLAN_VISIBILITIES,
  paiseToRupees,
} from '../plans.constants';
import { EntitlementEditor } from './EntitlementEditor';
import * as tenantApi from '../../../api/tenants';

export const PlanFormModal = ({
  isOpen,
  onClose,
  onSave,
  editingPlan,
  registry,
  loading,
}) => {
  const [formData, setFormData] = useState(DEFAULT_PLAN_FORM_VALUES);
  const [errors, setErrors] = useState({});
  const [activeTab, setActiveTab] = useState('BASIC');

  // Tenant search combobox state (for CUSTOM plans)
  const [tenantQuery, setTenantQuery] = useState('');
  const [tenantResults, setTenantResults] = useState([]);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [isTenantDropdownOpen, setIsTenantDropdownOpen] = useState(false);
  const tenantSearchRef = useRef(null);

  // Clone flag check: If _isClone is true, treat as a fresh creation
  const isClone = Boolean(editingPlan?._isClone);
  const isEditing = Boolean(editingPlan && !isClone);

  // Live edit locks from backend
  const editLocked = Boolean(isEditing && editingPlan?.locks?.editLocked);
  const locks = editingPlan?.locks || {};

  // Check if specific cycles existed previously (backend forbids modifying existing cycle prices when locked)
  const hadMonthlyPrice = isEditing && editingPlan?.monthlyPrice !== null && editingPlan?.monthlyPrice !== undefined;
  const hadQuarterlyPrice = isEditing && editingPlan?.quarterlyPrice !== null && editingPlan?.quarterlyPrice !== undefined;
  const hadAnnualPrice = isEditing && editingPlan?.annualPrice !== null && editingPlan?.annualPrice !== undefined;

  useEffect(() => {
    if (editingPlan) {
      setFormData({
        name: editingPlan.name || '',
        description: editingPlan.description || '',
        planType: editingPlan.planType || 'REGULAR',
        customTenantId: editingPlan.customTenantId || '',
        visibility: editingPlan.visibility || 'PUBLIC',
        sortOrder: editingPlan.sortOrder ?? 0,
        badgeText: editingPlan.badgeText || '',
        // Convert integer Paise from backend to Rupees for form inputs
        monthlyPrice: paiseToRupees(editingPlan.monthlyPrice) ?? 0,
        quarterlyPrice: paiseToRupees(editingPlan.quarterlyPrice),
        annualPrice: paiseToRupees(editingPlan.annualPrice),
        originalPrice: paiseToRupees(editingPlan.originalPrice),
        offerValidUntil: editingPlan.offerValidUntil
          ? new Date(editingPlan.offerValidUntil).toISOString().slice(0, 16)
          : null,
        hasTrial: editingPlan.hasTrial ?? false,
        trialDays: editingPlan.trialDays ?? 14,
        entitlements: editingPlan.entitlements ? { ...editingPlan.entitlements } : {},
      });

      if (editingPlan.customTenantId) {
        setSelectedTenant({
          id: editingPlan.customTenantId,
          name: editingPlan.tenant?.name || editingPlan.customTenantId,
          email: editingPlan.tenant?.email || '',
        });
      } else {
        setSelectedTenant(null);
      }
    } else {
      setFormData(DEFAULT_PLAN_FORM_VALUES);
      setSelectedTenant(null);
    }
    setErrors({});
    setActiveTab('BASIC');
    setTenantQuery('');
    setTenantResults([]);
  }, [editingPlan, isOpen]);

  // Close tenant dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (tenantSearchRef.current && !tenantSearchRef.current.contains(e.target)) {
        setIsTenantDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced tenant search
  useEffect(() => {
    if (!isOpen || formData.planType !== 'CUSTOM' || isEditing) return;
    if (!tenantQuery || tenantQuery.trim().length < 2) {
      setTenantResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setTenantLoading(true);
        let res = null;
        if (typeof tenantApi.getTenants === 'function') {
          res = await tenantApi.getTenants({ search: tenantQuery.trim(), limit: 8 });
        } else if (tenantApi.default && typeof tenantApi.default.getTenants === 'function') {
          res = await tenantApi.default.getTenants({ search: tenantQuery.trim(), limit: 8 });
        }
        const list = res?.data || res?.tenants || (Array.isArray(res) ? res : []);
        setTenantResults(list);
        setIsTenantDropdownOpen(true);
      } catch (err) {
        console.error('Failed to search tenants:', err);
      } finally {
        setTenantLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [tenantQuery, formData.planType, isEditing, isOpen]);

    // Feature 3: Calculate cycle discount percentages vs monthly (called unconditionally before early return)
  const monthlyRupees = Number(formData.monthlyPrice) || 0;
  const quarterlyDiscount = useMemo(() => {
    if (monthlyRupees <= 0 || !formData.quarterlyPrice) return null;
    const base = monthlyRupees * 3;
    const current = Number(formData.quarterlyPrice);
    if (current <= 0 || isNaN(current)) return null;
    const savings = Math.round(((base - current) / base) * 100);
    return savings;
  }, [monthlyRupees, formData.quarterlyPrice]);


  const annualDiscount = useMemo(() => {
    if (monthlyRupees <= 0 || !formData.annualPrice) return null;
    const base = monthlyRupees * 12;
    const current = Number(formData.annualPrice);
    if (current <= 0 || isNaN(current)) return null;
    const savings = Math.round(((base - current) / base) * 100);
    return savings;
  }, [monthlyRupees, formData.annualPrice]);


  if (!isOpen) return null;


  const handleInputChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };


      if (field === 'planType') {
        if (value === 'CUSTOM') {
          next.visibility = 'ADMIN_ONLY';
          next.hasTrial = false;
        } else if (prev.planType === 'CUSTOM') {
          next.customTenantId = '';
          next.visibility = 'PUBLIC';
          setSelectedTenant(null);
        }
      }
      return next;
    });


    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
  };


  const handleSelectTenant = (tenant) => {
    setSelectedTenant(tenant);
    handleInputChange('customTenantId', tenant.id);
    setIsTenantDropdownOpen(false);
    setTenantQuery('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setErrors({});
      const payload = {
        ...formData,
        _isUpdate: isEditing,
      };

      // Native validator converts Rupees to Paise and strips immutable fields for updates
      const validated = await planSchema.validate(payload, { isUpdate: isEditing });
      await onSave(validated);
    } catch (err) {
      if (err.name === 'ValidationError') {
        const validationErrors = {};
        err.inner.forEach((error) => {
          if (error.path) validationErrors[error.path] = error.message;
        });
        setErrors(validationErrors);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full shadow-2xl border border-gray-100 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/60 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-gray-900">
                {isClone
                  ? `Duplicate Plan: ${editingPlan.name.replace(' (Copy)', '')}`
                  : isEditing
                  ? `Edit Plan: ${editingPlan.name}`
                  : 'Create Subscription Plan'}
              </h3>
              {editLocked && (
                <span className="flex items-center gap-1 text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md">
                  <Lock className="w-3 h-3" /> Edit Locked
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500">
              Configure plan metadata, pricing cycles, and dynamic entitlements
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Lock Warning Banner */}
        {editLocked && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                This plan currently has active subscribers ({locks.liveSubscriptions || 0} live, {locks.activeMandates || 0} mandates).
              </p>
              <p className="text-amber-800 text-[11px] mt-0.5">
                Existing cycle prices and entitlement limits are locked to protect ongoing subscriptions. You can still add new billing cycles, modify plan name, visibility, badges, and trial duration.
              </p>
            </div>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex border-b border-gray-200 bg-white px-6 gap-6 text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('BASIC')}
            className={`py-3 border-b-2 transition-colors ${
              activeTab === 'BASIC'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            1. Basic & Pricing Settings
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ENTITLEMENTS')}
            className={`py-3 border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'ENTITLEMENTS'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <span>2. Entitlement Quotas & Features</span>
            {editLocked && <Lock className="w-3 h-3 text-amber-500" />}
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === 'BASIC' && (
            <div className="space-y-6">
              {/* Section 1: Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Plan Type {isEditing && <span className="text-gray-400 font-normal">(Immutable)</span>}
                  </label>
                  <select
                    disabled={isEditing}
                    value={formData.planType}
                    onChange={(e) => handleInputChange('planType', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                  >
                    {Object.entries(PLAN_TYPES).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Visibility Mode
                  </label>
                  <select
                    disabled={formData.planType === 'CUSTOM'}
                    value={formData.visibility}
                    onChange={(e) => handleInputChange('visibility', e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                  >
                    {Object.entries(PLAN_VISIBILITIES).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Badge Text <span className="text-gray-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Most Popular"
                    value={formData.badgeText || ''}
                    onChange={(e) => handleInputChange('badgeText', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.badgeText && (
                    <p className="text-[11px] text-red-500 mt-1">{errors.badgeText}</p>
                  )}
                </div>
              </div>

              {/* Section 2: Custom Tenant Selector (Feature 4) */}
              {formData.planType === 'CUSTOM' && (
                <div className="p-4 bg-purple-50/70 border border-purple-200 rounded-xl space-y-3" ref={tenantSearchRef}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-purple-900 text-xs font-bold">
                      <ShieldAlert className="w-4 h-4 text-purple-600" />
                      <span>Dedicated Tenant Mapping {isEditing && '(Locked)'}</span>
                    </div>
                    {isEditing && (
                      <span className="text-[11px] text-purple-700 font-mono">
                        Tenant ID: {formData.customTenantId}
                      </span>
                    )}
                  </div>

                  {/* Active Selected Tenant Display */}
                  {selectedTenant ? (
                    <div className="flex items-center justify-between p-3 bg-white rounded-lg border border-purple-200 shadow-sm">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs">
                          {selectedTenant.name ? selectedTenant.name.charAt(0).toUpperCase() : 'T'}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-gray-900">{selectedTenant.name}</p>
                          <div className="flex items-center gap-2 text-[11px] text-gray-500">
                            {selectedTenant.email && (
                              <span className="flex items-center gap-1">
                                <Mail className="w-3 h-3 text-gray-400" /> {selectedTenant.email}
                              </span>
                            )}
                            <span className="font-mono text-purple-600 text-[10px]">({selectedTenant.id})</span>
                          </div>
                        </div>
                      </div>

                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTenant(null);
                            handleInputChange('customTenantId', '');
                          }}
                          className="text-xs text-red-600 hover:text-red-700 font-semibold px-2 py-1 rounded hover:bg-red-50"
                        >
                          Change
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative flex items-center">
                        <Search className="w-4 h-4 text-purple-400 absolute left-3 pointer-events-none" />
                        <input
                          type="text"
                          placeholder="Search tenant by company name, email, or username..."
                          value={tenantQuery}
                          onChange={(e) => setTenantQuery(e.target.value)}
                          onFocus={() => {
                            if (tenantResults.length > 0) setIsTenantDropdownOpen(true);
                          }}
                          className="w-full pl-9 pr-9 py-2 text-xs border border-purple-300 rounded-lg focus:ring-2 focus:ring-purple-500 bg-white"
                        />
                        {tenantLoading && (
                          <Loader2 className="w-4 h-4 text-purple-500 animate-spin absolute right-3" />
                        )}
                      </div>

                      {/* Dropdown Results */}
                      {isTenantDropdownOpen && tenantResults.length > 0 && (
                        <div className="absolute top-full left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white rounded-xl shadow-xl border border-gray-200 z-30 divide-y divide-gray-100">
                          {tenantResults.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleSelectTenant(t)}
                              className="w-full text-left p-2.5 hover:bg-purple-50 flex items-center justify-between transition-colors"
                            >
                              <div>
                                <p className="text-xs font-bold text-gray-900">{t.name || t.companyName || 'Unnamed'}</p>
                                <p className="text-[11px] text-gray-500 flex items-center gap-1">
                                  <span>{t.email}</span>
                                  {t.username && <span>• @{t.username}</span>}
                                </p>
                              </div>
                              <span className="font-mono text-[10px] text-gray-400 bg-gray-50 px-1.5 py-0.5 rounded">
                                {t.id}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {isTenantDropdownOpen && !tenantLoading && tenantQuery.trim().length >= 2 && tenantResults.length === 0 && (
                        <div className="absolute top-full left-0 right-0 mt-1 p-3 bg-white rounded-xl shadow-lg border border-gray-200 z-30 text-center text-xs text-gray-500">
                          No matching tenants found.
                        </div>
                      )}
                    </div>
                  )}

                  {errors.customTenantId && (
                    <p className="text-[11px] text-red-600 mt-1">{errors.customTenantId}</p>
                  )}
                </div>
              )}

              {/* Section 3: Name & Description */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Plan Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Growth Plan"
                    value={formData.name}
                    onChange={(e) => handleInputChange('name', e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                  {errors.name && (
                    <p className="text-[11px] text-red-500 mt-1">{errors.name}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.sortOrder}
                    onChange={(e) =>
                      handleInputChange('sortOrder', parseInt(e.target.value, 10) || 0)
                    }
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Description
                </label>
                <textarea
                  rows="2"
                  placeholder="Short description of who this plan is suitable for..."
                  value={formData.description || ''}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Section 4: Pricing Cycles with Discount Helpers (Feature 3) */}
              <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                    <span>Pricing Cycles (INR ₹)</span>
                  </h4>
                  <span className="text-[11px] text-gray-500">
                    Enter rates in Rupees (stored securely in paise)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Monthly Price */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-gray-700">
                        Monthly Price <span className="text-red-500">*</span>
                      </label>
                      {hadMonthlyPrice && editLocked && (
                        <span className="flex items-center gap-0.5 text-[10px] text-amber-700 font-medium">
                          <Lock className="w-2.5 h-2.5" /> Locked
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={hadMonthlyPrice && editLocked}
                      value={formData.monthlyPrice}
                      onChange={(e) =>
                        handleInputChange('monthlyPrice', parseFloat(e.target.value) || 0)
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    {errors.monthlyPrice && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.monthlyPrice}</p>
                    )}
                  </div>

                  {/* Quarterly Price */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-gray-700">
                        Quarterly Price <span className="text-gray-400 font-normal">(Optional)</span>
                      </label>
                      {hadQuarterlyPrice && editLocked ? (
                        <span className="flex items-center gap-0.5 text-[10px] text-amber-700 font-medium">
                          <Lock className="w-2.5 h-2.5" /> Locked
                        </span>
                      ) : !hadQuarterlyPrice && editLocked ? (
                        <span className="text-[10px] text-emerald-700 font-medium">
                          + New Cycle Allowed
                        </span>
                      ) : null}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={hadQuarterlyPrice && editLocked}
                      placeholder="Leave empty if unoffered"
                      value={formData.quarterlyPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'quarterlyPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    {/* Quarterly Discount Helper */}
                    {quarterlyDiscount !== null && (
                      <div className="mt-1 flex items-center gap-1 text-[11px]">
                        <Percent className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span className={quarterlyDiscount > 0 ? 'text-emerald-700 font-semibold' : 'text-gray-500'}>
                          {quarterlyDiscount > 0 ? `${quarterlyDiscount}% quarterly savings` : 'No savings vs monthly'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Annual Price */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-gray-700">
                        Annual Price <span className="text-gray-400 font-normal">(Optional)</span>
                      </label>
                      {hadAnnualPrice && editLocked ? (
                        <span className="flex items-center gap-0.5 text-[10px] text-amber-700 font-medium">
                          <Lock className="w-2.5 h-2.5" /> Locked
                        </span>
                      ) : !hadAnnualPrice && editLocked ? (
                        <span className="text-[10px] text-emerald-700 font-medium">
                          + New Cycle Allowed
                        </span>
                      ) : null}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={hadAnnualPrice && editLocked}
                      placeholder="Leave empty if unoffered"
                      value={formData.annualPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'annualPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    {/* Annual Discount Helper */}
                    {annualDiscount !== null && (
                      <div className="mt-1 flex items-center gap-1 text-[11px]">
                        <Percent className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span className={annualDiscount > 0 ? 'text-emerald-700 font-semibold' : 'text-gray-500'}>
                          {annualDiscount > 0 ? `${annualDiscount}% annual savings` : 'No savings vs monthly'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-200 pt-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Original Strikethrough Price <span className="text-gray-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Must be > Monthly Price"
                      value={formData.originalPrice ?? ''}
                      onChange={(e) =>
                        handleInputChange(
                          'originalPrice',
                          e.target.value === '' ? null : parseFloat(e.target.value)
                        )
                      }
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {errors.originalPrice && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.originalPrice}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Offer Valid Until <span className="text-gray-400 font-normal">(Must be future date)</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={formData.offerValidUntil || ''}
                      onChange={(e) => handleInputChange('offerValidUntil', e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                    {errors.offerValidUntil && (
                      <p className="text-[11px] text-red-500 mt-1">{errors.offerValidUntil}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Section 5: Trial Settings */}
              {formData.planType !== 'CUSTOM' && (
                <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.hasTrial}
                        onChange={(e) => handleInputChange('hasTrial', e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                      />
                      <span className="text-xs font-bold text-gray-800">
                        Enable Free Trial Period
                      </span>
                    </label>
                  </div>

                  {formData.hasTrial && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-600">Duration:</span>
                      <input
                        type="number"
                        min="1"
                        max="365"
                        value={formData.trialDays}
                        onChange={(e) =>
                          handleInputChange('trialDays', parseInt(e.target.value, 10) || 14)
                        }
                        className="w-20 px-2 py-1 text-xs font-bold border border-blue-300 rounded-lg text-center"
                      />
                      <span className="text-xs text-gray-600">Days</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'ENTITLEMENTS' && (
            <EntitlementEditor
              entitlements={formData.entitlements}
              onChange={(updated) => handleInputChange('entitlements', updated)}
              registry={registry}
              disabled={editLocked}
            />
          )}
        </form>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-between shrink-0">
          <div className="text-xs text-gray-500">
            {activeTab === 'BASIC' ? 'Step 1 of 2' : 'Step 2 of 2'}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
            >
              Cancel
            </button>

            {activeTab === 'BASIC' ? (
              <button
                type="button"
                onClick={() => setActiveTab('ENTITLEMENTS')}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors"
              >
                Next: Config Entitlements &rarr;
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>
                  {loading
                    ? 'Saving Plan...'
                    : isClone
                    ? 'Create Cloned Plan'
                    : isEditing
                    ? 'Update Plan'
                    : 'Create Plan'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

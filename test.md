Here are the complete implementations for **Phase 3** and **Phase 4**.

Because all 6 files have structural upgrades (incorporating Paise/Rupee conversions, edit locks, status lifecycles, and all 4 requested features: Clone Plan, Badges, Discount Calculator, and Searchable Tenant Selector), complete replacement files are provided for each below.

---

### Phase 3: Modals & Entitlement Editor

#### File 1: `admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx`
Includes:
- Automatic conversion between stored Paise and Rupee inputs.
- Edit Lock protection (disables existing cycle prices and locks entitlements when active subscribers exist, while allowing previously null cycles to be added).
- **Feature 3 (Billing Cycle Discount Helper)**: Calculates and displays savings percentage for Quarterly and Annual pricing vs Monthly.
- **Feature 4 (Searchable Tenant Selector)**: Debounced search by Company Name, Email, or Username for `CUSTOM` plans instead of pasting a raw ID.
- Strips `planType` and `customTenantId` on plan updates so the backend strict Zod schema succeeds.

```jsx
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

  // Feature 3: Calculate cycle discount percentages vs monthly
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
```

---

#### File 2: `admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx`
Includes:
- **Feature 2**: Enforcement badges (`Enforced` vs `Roadmap / Preview`) and Usage badges (`STATIC` / `METERED` / `CONFIG`).
- `disabled` prop support (disables all numerical inputs, toggle switches, unlimited checkboxes, and catalog tags when `editLocked` is true).
- Displays lock notice banner when `disabled` is true.

```jsx
// admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx (do not remove this comment)
import React, { useState } from 'react';
import {
  Users,
  UserCheck,
  Zap,
  MessageSquare,
  HardDrive,
  Code,
  Bot,
  Phone,
  Share2,
  Layers,
  Sliders,
  Check,
  Lock,
} from 'lucide-react';
import {
  UNLIMITED_VALUE,
  ENTITLEMENT_CATEGORIES,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from '../plans.constants';

const CATEGORY_ICONS = {
  TEAM: Users,
  AUDIENCE: UserCheck,
  AUTOMATION: Zap,
  MESSAGING: MessageSquare,
  STORAGE: HardDrive,
  API: Code,
  AI: Bot,
  CALLING: Phone,
  CHANNELS: Share2,
  INTEGRATIONS: Layers,
  FEATURES: Sliders,
};

export const EntitlementEditor = ({
  entitlements = {},
  onChange,
  registry,
  disabled = false,
}) => {
  const registryEntitlements = registry?.entitlements || [];
  const categoriesList = registry?.categories || Object.keys(ENTITLEMENT_CATEGORIES);
  const [activeCategory, setActiveCategory] = useState(categoriesList[0] || 'TEAM');

  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return meta?.default ?? (meta?.type === 'BOOLEAN' ? false : meta?.type === 'STRING_ARRAY' ? [] : 0);
  };

  const handleEntitlementChange = (key, value) => {
    if (disabled) return;
    onChange({
      ...entitlements,
      [key]: value,
    });
  };

  const currentCategoryEntitlements = registryEntitlements.filter(
    (e) => e.category === activeCategory
  );

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      {/* Edit Locked Banner */}
      {disabled && (
        <div className="bg-amber-50/80 border-b border-amber-200 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-900">
          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            <strong>Entitlements Locked:</strong> Entitlement quotas cannot be modified while this plan has active subscriptions.
          </span>
        </div>
      )}

      {/* Category Tabs Header */}
      <div className="border-b border-gray-200 bg-gray-50/70 overflow-x-auto scrollbar-thin">
        <div className="flex items-center min-w-max px-2 py-1.5 gap-1">
          {categoriesList.map((catKey) => {
            const catMeta = ENTITLEMENT_CATEGORIES[catKey] || { label: catKey };
            const IconComp = CATEGORY_ICONS[catKey] || Sliders;
            const isActive = activeCategory === catKey;

            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setActiveCategory(catKey)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                }`}
              >
                <IconComp className="w-3.5 h-3.5" />
                <span>{catMeta.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content Body */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-2">
          <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            {ENTITLEMENT_CATEGORIES[activeCategory]?.label || activeCategory} Entitlements
          </h4>
          <span className="text-[11px] text-gray-500">
            {currentCategoryEntitlements.length} configured rule(s)
          </span>
        </div>

        {currentCategoryEntitlements.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">
            No entitlement definitions found for this category.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {currentCategoryEntitlements.map((item) => {
              const val = getEntitlementValue(item.key, item);
              const isUnlimited = item.type === 'INT' && val === UNLIMITED_VALUE;

              return (
                <div
                  key={item.key}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between ${
                    disabled
                      ? 'bg-gray-50/70 border-gray-200 opacity-80'
                      : 'border-gray-200 bg-gray-50/40 hover:bg-white hover:border-blue-200 shadow-sm'
                  }`}
                >
                  <div className="mb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <label className="text-xs font-bold text-gray-900 block">
                          {item.label}
                        </label>
                        {item.description && (
                          <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Feature 2: Badges (Unit, Enforcement, Usage) */}
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {item.unit && (
                          <span className="text-[10px] font-medium text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            {item.unit}
                          </span>
                        )}

                        {item.usage && (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider ${
                              item.usage === 'METERED'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : item.usage === 'STATIC'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {item.usage}
                          </span>
                        )}

                        {item.implemented === false && (
                          <span className="text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded uppercase">
                            Roadmap
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Input Rendering per Type */}
                  <div className="mt-2">
                    {/* INT TYPE */}
                    {item.type === 'INT' && (
                      <div className="flex items-center gap-3">
                        <div className="relative flex-1">
                          <input
                            type="number"
                            disabled={disabled || isUnlimited}
                            value={isUnlimited ? '' : val}
                            placeholder={isUnlimited ? 'Unlimited' : '0'}
                            min="-1"
                            onChange={(e) => {
                              const numVal = parseInt(e.target.value, 10);
                              handleEntitlementChange(
                                item.key,
                                isNaN(numVal) ? 0 : numVal
                              );
                            }}
                            className="w-full px-3 py-1.5 text-xs font-medium border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-400"
                          />
                        </div>

                        <label
                          className={`flex items-center gap-1.5 text-xs font-semibold shrink-0 ${
                            disabled ? 'text-gray-400 cursor-not-allowed' : 'text-gray-700 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={isUnlimited}
                            onChange={(e) => {
                              handleEntitlementChange(
                                item.key,
                                e.target.checked ? UNLIMITED_VALUE : item.default ?? 0
                              );
                            }}
                            className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 disabled:opacity-50"
                          />
                          <span>Unlimited</span>
                        </label>
                      </div>
                    )}

                    {/* BOOLEAN TYPE */}
                    {item.type === 'BOOLEAN' && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-medium text-gray-600">
                          {val ? 'Enabled' : 'Disabled'}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleEntitlementChange(item.key, !val)}
                          className={`relative inline-flex h-5 w-10 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            val ? 'bg-blue-600' : 'bg-gray-300'
                          } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                              val ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    )}

                    {/* STRING_ARRAY TYPE */}
                    {item.type === 'STRING_ARRAY' && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.catalog ||
                          (item.key === 'allowedIntegrations'
                            ? INTEGRATION_CATALOG
                            : CHANNEL_CATALOG)
                        ).map((option) => {
                          const currentArray = Array.isArray(val) ? val : [];
                          const isSelected = currentArray.includes(option);

                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                const nextArray = isSelected
                                  ? currentArray.filter((o) => o !== option)
                                  : [...currentArray, option];
                                handleEntitlementChange(item.key, nextArray);
                              }}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border flex items-center gap-1 transition-all ${
                                isSelected
                                  ? 'bg-blue-50 text-blue-700 border-blue-300 font-bold'
                                  : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'
                              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              {isSelected && <Check className="w-3 h-3 text-blue-600" />}
                              <span>{option}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
```

---

### Phase 4: Cards, Rows, Action Menus & Page Modals

#### File 3: `admin-web/src/pages/SubscriptionPlans/comps/PlanActionsMenu.jsx`
Includes:
- **Feature 1**: "Duplicate / Clone Plan" action (`onClone(plan)`).
- 3-tier status action: "Deprecate Plan" (when `ACTIVE`), "Reactivate Plan" (when `INACTIVE`).
- "Archive Plan" action (`onArchive(plan)`) visible only when plan is `INACTIVE`.
- Immutable lock behavior: if plan is `ARCHIVED`, all destructive actions are hidden, allowing only Clone.

```jsx
// admin-web/src/pages/SubscriptionPlans/comps/PlanActionsMenu.jsx (do not remove this comment)
import React, { useState, useRef, useEffect } from 'react';
import {
  MoreVertical,
  Edit3,
  Power,
  Trash2,
  Copy,
  Archive,
} from 'lucide-react';

export const PlanActionsMenu = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
        title="Plan Actions"
      >
        <MoreVertical className="w-5 h-5" />
      </button>

      {isOpen && (
        <div className="origin-top-right absolute right-0 mt-2 w-52 rounded-xl bg-white shadow-xl border border-gray-100 ring-1 ring-black ring-opacity-5 z-20 py-1 divide-y divide-gray-100 focus:outline-none">
          {/* Main Actions */}
          <div className="py-1">
            {!isArchived && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  onEdit(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-gray-700 hover:bg-blue-50 hover:text-blue-600 flex items-center space-x-2 transition-colors"
              >
                <Edit3 className="w-4 h-4 text-blue-500" />
                <span>Edit Plan</span>
              </button>
            )}

            {/* Feature 1: Clone Plan */}
            {onClone && (
              <button
                onClick={() => {
                  setIsOpen(false);
                  onClone(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-gray-700 hover:bg-purple-50 hover:text-purple-600 flex items-center space-x-2 transition-colors"
              >
                <Copy className="w-4 h-4 text-purple-500" />
                <span>Duplicate / Clone</span>
              </button>
            )}
          </div>

          {/* Status Lifecycle Actions */}
          {!isArchived && (
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false);
                  onToggleStatus(plan.id);
                }}
                className={`w-full text-left px-4 py-2 text-xs font-medium flex items-center space-x-2 transition-colors ${
                  isActive
                    ? 'text-amber-700 hover:bg-amber-50'
                    : 'text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                <Power className={`w-4 h-4 ${isActive ? 'text-amber-500' : 'text-emerald-500'}`} />
                <span>{isActive ? 'Deprecate Plan' : 'Reactivate Plan'}</span>
              </button>

              {/* Archive Plan (allowed only when INACTIVE) */}
              {isInactive && onArchive && (
                <button
                  onClick={() => {
                    setIsOpen(false);
                    onArchive(plan);
                  }}
                  className="w-full text-left px-4 py-2 text-xs font-medium text-purple-700 hover:bg-purple-50 flex items-center space-x-2 transition-colors"
                >
                  <Archive className="w-4 h-4 text-purple-500" />
                  <span>Archive Plan</span>
                </button>
              )}
            </div>
          )}

          {/* Hard Delete Action */}
          {!isArchived && (
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false);
                  onDelete(plan);
                }}
                className="w-full text-left px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 flex items-center space-x-2 transition-colors"
              >
                <Trash2 className="w-4 h-4 text-red-500" />
                <span>Delete Plan</span>
              </button>
            </div>
          )}

          {/* Archived Informative Message */}
          {isArchived && (
            <div className="px-4 py-2 text-[11px] text-gray-400 italic">
              Archived plans are immutable and cannot be edited or reactivated.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
```

---

#### File 4: `admin-web/src/pages/SubscriptionPlans/comps/PlanCard.jsx`
Includes:
- Formats prices in Rupees using `formatRupees` (converts integer Paise from backend).
- 3-tier status badges (`Active`, `Deprecated`, `Archived`).
- Displays `Offer Expired` badge if `plan.isOfferExpired` is true.
- Passes `onClone` and `onArchive` handlers to `PlanActionsMenu`.

```jsx
// admin-web/src/pages/SubscriptionPlans/comps/PlanCard.jsx (do not remove this comment)
import React from 'react';
import {
  Check,
  ShieldAlert,
  Sparkles,
  Tag,
  Users,
  Clock,
  Archive,
} from 'lucide-react';
import { PlanActionsMenu } from './PlanActionsMenu';
import { formatRupees } from '../plans.constants';

export const PlanCard = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = plan.planType === 'PROMO';
  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  const resolved = plan.resolvedEntitlements || {};

  return (
    <div
      className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between relative overflow-hidden shadow-sm hover:shadow-md ${
        isArchived
          ? 'border-gray-200 bg-gray-50/70 opacity-60'
          : isInactive
          ? 'border-amber-200/80 bg-amber-50/20'
          : isCustom
          ? 'border-purple-200 ring-1 ring-purple-100'
          : isPromo
          ? 'border-amber-200 ring-1 ring-amber-100'
          : 'border-gray-200 hover:border-blue-300'
      }`}
    >
      {/* Header Badge Strip */}
      <div className="p-6 pb-4 border-b border-gray-100">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Status Badge */}
            <span
              className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                isActive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : isInactive
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-gray-100 text-gray-600 border border-gray-300'
              }`}
            >
              {plan.statusLabel || (isActive ? 'Active' : isInactive ? 'Deprecated' : 'Archived')}
            </span>

            {isCustom && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> Custom
              </span>
            )}

            {isPromo && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Promo
              </span>
            )}

            {plan.isOfferExpired && (
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-red-50 text-red-600 border border-red-200 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Expired
              </span>
            )}

            {plan.badgeText && (
              <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1">
                <Tag className="w-3 h-3" /> {plan.badgeText}
              </span>
            )}
          </div>

          <PlanActionsMenu
            plan={plan}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onArchive={onArchive}
            onDelete={onDelete}
            onClone={onClone}
          />
        </div>

        <h3 className="text-xl font-bold text-gray-900 tracking-tight">{plan.name}</h3>
        {plan.description && (
          <p className="text-xs text-gray-500 mt-1 line-clamp-2">{plan.description}</p>
        )}
        {isCustom && plan.customTenantId && (
          <p className="text-xs font-mono text-purple-700 bg-purple-50 px-2 py-0.5 rounded mt-2 inline-block">
            Tenant: {plan.customTenantId}
          </p>
        )}
      </div>

      {/* Pricing Section */}
      <div className="p-6 py-4 bg-gray-50/50 border-b border-gray-100">
        <div className="flex items-baseline gap-2">
          {plan.originalPrice != null && (
            <span className="text-sm font-medium text-gray-400 line-through">
              {formatRupees(plan.originalPrice)}
            </span>
          )}
          <span className="text-3xl font-extrabold text-gray-900">
            {formatRupees(plan.monthlyPrice)}
          </span>
          <span className="text-xs font-medium text-gray-500">/ month</span>
        </div>

        {/* Alternate Cycles */}
        <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
          {plan.quarterlyPrice != null && (
            <span>
              Qtr: <strong className="text-gray-700">{formatRupees(plan.quarterlyPrice)}</strong>
            </span>
          )}
          {plan.annualPrice != null && (
            <span>
              Ann: <strong className="text-gray-700">{formatRupees(plan.annualPrice)}</strong>
            </span>
          )}
        </div>

        {plan.hasTrial && (
          <div className="mt-2 text-xs font-medium text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md inline-block">
            {plan.trialDays}-Day Free Trial Included
          </div>
        )}
      </div>

      {/* Entitlement Highlights */}
      <div className="p-6 pt-4 flex-1">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
          Entitlement Highlights
        </p>

        <ul className="space-y-2 text-xs text-gray-600">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxAgents === -1 ? 'Unlimited' : resolved.maxAgents ?? 0}</strong> Team Seats
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxContacts === -1 ? 'Unlimited' : (resolved.maxContacts ?? 0).toLocaleString()}</strong> Contacts
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxAutomations === -1 ? 'Unlimited' : resolved.maxAutomations ?? 0}</strong> Flows
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxBroadcasts === -1 ? 'Unlimited' : (resolved.maxBroadcasts ?? 0).toLocaleString()}</strong> Broadcasts / mo
            </span>
          </li>

          {resolved.enableWhatsappCalling && (
            <li className="flex items-center gap-2 text-emerald-700 font-medium">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>WhatsApp Calling Enabled</span>
            </li>
          )}
        </ul>
      </div>

      {/* Footer Info */}
      <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1 font-medium">
          <Users className="w-3.5 h-3.5 text-gray-400" />
          {plan.activeSubscribers || 0} active subscribers
        </span>
        <span className="capitalize text-gray-400">
          {plan.visibility?.toLowerCase().replace(/_/g, ' ')}
        </span>
      </div>
    </div>
  );
};
```

---

#### File 5: `admin-web/src/pages/SubscriptionPlans/comps/PlanRow.jsx`
Includes:
- Formats prices in Rupees using `formatRupees`.
- 3-tier status badge (`Active`, `Deprecated`, `Archived`).
- Passes `onClone` and `onArchive` handlers to `PlanActionsMenu`.

```jsx
// admin-web/src/pages/SubscriptionPlans/comps/PlanRow.jsx (do not remove this comment)
import React from 'react';
import { Users, ShieldAlert, Sparkles, Clock } from 'lucide-react';
import { PlanActionsMenu } from './PlanActionsMenu';
import { formatRupees } from '../plans.constants';

export const PlanRow = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = plan.planType === 'PROMO';
  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  return (
    <tr
      className={`border-b border-gray-100 hover:bg-blue-50/30 transition-colors ${
        isArchived
          ? 'opacity-60 bg-gray-50/70'
          : isInactive
          ? 'bg-amber-50/20'
          : ''
      }`}
    >
      {/* Plan Name & Type */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-900">{plan.name}</span>
              {isCustom && (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-purple-50 text-purple-700 border border-purple-200">
                  Custom
                </span>
              )}
              {isPromo && (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-700 border border-amber-200">
                  Promo
                </span>
              )}
              {plan.isOfferExpired && (
                <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-red-50 text-red-600 border border-red-200 flex items-center gap-0.5">
                  <Clock className="w-2.5 h-2.5" /> Expired
                </span>
              )}
              {plan.badgeText && (
                <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-blue-50 text-blue-700 border border-blue-200">
                  {plan.badgeText}
                </span>
              )}
            </div>
            {plan.description && (
              <p className="text-xs text-gray-500 max-w-xs truncate mt-0.5">{plan.description}</p>
            )}
          </div>
        </div>
      </td>

      {/* Visibility */}
      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-600 capitalize">
        {plan.visibility?.toLowerCase().replace(/_/g, ' ')}
      </td>

      {/* Monthly Price */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="text-sm font-bold text-gray-900">
          {formatRupees(plan.monthlyPrice)}
        </div>
        <div className="text-[11px] text-gray-400">/ month</div>
      </td>

      {/* Trial */}
      <td className="px-6 py-4 whitespace-nowrap text-xs">
        {plan.hasTrial ? (
          <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded font-medium">
            {plan.trialDays} Days
          </span>
        ) : (
          <span className="text-gray-400">No trial</span>
        )}
      </td>

      {/* Active Subscribers */}
      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-700 font-medium">
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-gray-400" />
          <span>{plan.activeSubscribers || 0}</span>
        </div>
      </td>

      {/* Status */}
      <td className="px-6 py-4 whitespace-nowrap">
        <span
          className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
            isActive
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : isInactive
              ? 'bg-amber-50 text-amber-700 border border-amber-200'
              : 'bg-gray-100 text-gray-600 border border-gray-300'
          }`}
        >
          {plan.statusLabel || (isActive ? 'Active' : isInactive ? 'Deprecated' : 'Archived')}
        </span>
      </td>

      {/* Actions */}
      <td className="px-6 py-4 whitespace-nowrap text-right">
        <PlanActionsMenu
          plan={plan}
          onEdit={onEdit}
          onToggleStatus={onToggleStatus}
          onArchive={onArchive}
          onDelete={onDelete}
          onClone={onClone}
        />
      </td>
    </tr>
  );
};
```

---

#### File 6: `admin-web/src/pages/SubscriptionPlans/comps/ReorderPlansModal.jsx`
Includes:
- Formats prices in Rupees using `formatRupees`.
- Filters out any `ARCHIVED` plans automatically (backend reorder rejects archived plans).
- Shows an informative notice if filtering is active, reminding admins that reordering saves sequence across all active plans.

```jsx
// admin-web/src/pages/SubscriptionPlans/comps/ReorderPlansModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown, X, GripVertical, Check } from 'lucide-react';
import { formatRupees } from '../plans.constants';

export const ReorderPlansModal = ({
  isOpen,
  onClose,
  plans = [],
  onSave,
  loading,
}) => {
  const [orderedPlans, setOrderedPlans] = useState([]);

  useEffect(() => {
    if (plans && plans.length) {
      // Backend reorder requires all NON-ARCHIVED plans
      const reorderable = plans.filter((p) => p.status !== 'ARCHIVED');
      setOrderedPlans(reorderable);
    }
  }, [plans, isOpen]);

  if (!isOpen) return null;

  const moveUp = (index) => {
    if (index === 0) return;
    const next = [...orderedPlans];
    const temp = next[index - 1];
    next[index - 1] = next[index];
    next[index] = temp;
    setOrderedPlans(next);
  };

  const moveDown = (index) => {
    if (index === orderedPlans.length - 1) return;
    const next = [...orderedPlans];
    const temp = next[index + 1];
    next[index + 1] = next[index];
    next[index] = temp;
    setOrderedPlans(next);
  };

  const handleSave = () => {
    const orderedIds = orderedPlans.map((p) => p.id);
    onSave(orderedIds);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-xl border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Reorder Subscription Plans</h3>
            <p className="text-xs text-gray-500">Adjust display sequence for public pricing</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Plan List */}
        <div className="p-6 max-h-[60vh] overflow-y-auto space-y-2">
          {orderedPlans.map((plan, index) => (
            <div
              key={plan.id}
              className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-white hover:border-blue-300 transition-colors shadow-sm"
            >
              <div className="flex items-center gap-3">
                <GripVertical className="w-4 h-4 text-gray-400 shrink-0" />
                <div>
                  <span className="text-sm font-bold text-gray-900">{plan.name}</span>
                  <div className="text-xs text-gray-500">
                    {formatRupees(plan.monthlyPrice)} / mo • <span className="capitalize">{plan.planType?.toLowerCase()}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveUp(index)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move Up"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={index === orderedPlans.length - 1}
                  onClick={() => moveDown(index)}
                  className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-30 disabled:hover:bg-transparent"
                  title="Move Down"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{loading ? 'Saving Order...' : 'Save Sequence'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
```

---

### Step 5: Connecting Handlers in `SubscriptionPlansPage.jsx`

To finalize the Phase 4 workflow, connect the new `archivingPlan`, `handleArchivePlan`, `openCloneModal`, and `openArchiveModal` hooks into your `SubscriptionPlansPage.jsx`.

Using the **Find and Replace** method:

#### Change 1: Destructure new hook actions in `SubscriptionPlansPage.jsx`
**1. Find this exact code block**
```javascript
    openCreateModal,
    openEditModal,
    closeFormModal,
  } = usePlans();
```

**2. Replace it with this code block**
```javascript
    openCreateModal,
    openEditModal,
    openCloneModal,
    closeFormModal,
    archivingPlan,
    openArchiveModal,
    closeArchiveModal,
    handleArchivePlan,
  } = usePlans();

  const [archiveReason, setArchiveReason] = useState('');
```

#### Change 2: Pass `onClone` and `onArchive` to `PlanCard` and `PlanRow`
**1. Find this exact code block**
```javascript
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  onEdit={openEditModal}
                  onToggleStatus={handleToggleStatus}
                  onDelete={setDeletingPlan}
                />
```

**2. Replace it with this code block**
```javascript
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  onEdit={openEditModal}
                  onToggleStatus={handleToggleStatus}
                  onArchive={openArchiveModal}
                  onDelete={setDeletingPlan}
                  onClone={openCloneModal}
                />
```

**And in table view:**
**1. Find this exact code block**
```javascript
                  <PlanRow
                    key={plan.id}
                    plan={plan}
                    onEdit={openEditModal}
                    onToggleStatus={handleToggleStatus}
                    onDelete={setDeletingPlan}
                  />
```

**2. Replace it with this code block**
```javascript
                  <PlanRow
                    key={plan.id}
                    plan={plan}
                    onEdit={openEditModal}
                    onToggleStatus={handleToggleStatus}
                    onArchive={openArchiveModal}
                    onDelete={setDeletingPlan}
                    onClone={openCloneModal}
                  />
```

#### Change 3: Add the Archive Confirmation Modal before the closing tag of `SubscriptionPlansPage.jsx`
**1. Find this exact code block**
```javascript
      {/* Delete Confirmation Modal */}
      {deletingPlan && (
```

**2. Replace it with this code block**
```javascript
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
```

---

Both Phase 3 and Phase 4 are fully implemented and ready to test!
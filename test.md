Here are the redesigned `EntitlementEditor.jsx` and `PlanFormModal.jsx` built around the V2 Dynamic Entitlement Engine, using `StyledSelect`, the `#125FE2` recessed dock aesthetic, and a locked modal height so switching between tabs or entitlement categories never causes the modal to jump.

---

### 1. `admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx`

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
  Infinity as InfinityIcon,
  Ban,
  Sparkles,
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

const USAGE_META = {
  STATIC: {
    label: 'Static DB',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200/80',
    tooltip: 'Checked live against database row counts',
  },
  METERED: {
    label: 'Metered / Mo',
    badgeClass: 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20',
    tooltip: 'Resets monthly per billing cycle with Credit Pool rollover',
  },
  CONFIG: {
    label: 'Throughput',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200/80',
    tooltip: 'Configures worker speed / system parameter',
  },
};

export const EntitlementEditor = ({
  entitlements = {},
  onChange,
  registry,
  disabled = false,
}) => {
  const registryEntitlements = registry?.entitlements || [];
  const categoriesList =
    registry?.categories || Object.keys(ENTITLEMENT_CATEGORIES);
  const [activeCategory, setActiveCategory] = useState(
    categoriesList[0] || 'TEAM'
  );

  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return (
      meta?.default ??
      (meta?.type === 'BOOLEAN'
        ? false
        : meta?.type === 'STRING_ARRAY'
        ? []
        : 0)
    );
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

  const ActiveCategoryIcon = CATEGORY_ICONS[activeCategory] || Sliders;

  return (
    <div className="space-y-4">
      {/* Edit Locked Notice */}
      {disabled && (
        <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-900 shadow-2xs">
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <Lock className="w-3.5 h-3.5" />
          </div>
          <div>
            <span className="font-bold">Entitlement Quotas Locked:</span>{' '}
            <span className="text-amber-800">
              Quotas and feature flags cannot be modified while this plan has active subscribers or mandates. Duplicate this plan to create a new version.
            </span>
          </div>
        </div>
      )}

      {/* Recessed Category Dock Bar */}
      <div className="bg-white border border-slate-200/85 rounded-xl p-2 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {categoriesList.map((catKey) => {
            const catMeta = ENTITLEMENT_CATEGORIES[catKey] || { label: catKey };
            const IconComp = CATEGORY_ICONS[catKey] || Sliders;
            const isActive = activeCategory === catKey;
            const catItemsCount = registryEntitlements.filter(
              (e) => e.category === catKey
            ).length;

            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setActiveCategory(catKey)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-all shrink-0 ${
                  isActive
                    ? 'bg-[#125FE2] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-[#F4F7FB]'
                }`}
              >
                <IconComp className="w-3.5 h-3.5 shrink-0" />
                <span>{catMeta.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {catItemsCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category Panel */}
      <div className="bg-white border border-slate-200/85 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden">
        {/* Category Subheader */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center">
              <ActiveCategoryIcon className="w-3.5 h-3.5" />
            </div>
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {ENTITLEMENT_CATEGORIES[activeCategory]?.label || activeCategory}{' '}
              Capabilities
            </h4>
          </div>
          <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
            {currentCategoryEntitlements.length}{' '}
            {currentCategoryEntitlements.length === 1 ? 'rule' : 'rules'}
          </span>
        </div>

        {/* Capabilities Grid */}
        <div className="p-4">
          {currentCategoryEntitlements.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No entitlement definitions found for this category.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {currentCategoryEntitlements.map((item) => {
                const val = getEntitlementValue(item.key, item);
                const isUnlimited =
                  item.type === 'INT' && val === UNLIMITED_VALUE;
                const isZeroBlocked = item.type === 'INT' && Number(val) === 0;
                const usageInfo = USAGE_META[item.usage];

                return (
                  <div
                    key={item.key}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                      disabled
                        ? 'bg-slate-50/70 border-slate-200/80 opacity-80'
                        : 'bg-[#F8FAFC]/60 border-slate-200/85 hover:bg-white hover:border-[#125FE2]/35 hover:shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]'
                    }`}
                  >
                    {/* Top Info & Badges */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <label className="text-xs font-bold text-slate-900">
                            {item.label}
                          </label>
                          {item.implemented === false && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded uppercase tracking-wider"
                              title="Roadmap placeholder capability"
                            >
                              <Sparkles className="w-2.5 h-2.5" />
                              Roadmap
                            </span>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Enforcement & Unit Badges */}
                      <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                        {item.unit && (
                          <span className="text-[10px] font-semibold text-slate-500 bg-white border border-slate-200/80 px-1.5 py-0.5 rounded-md">
                            {item.unit}
                          </span>
                        )}

                        {usageInfo && (
                          <span
                            title={usageInfo.tooltip}
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border uppercase tracking-wider ${usageInfo.badgeClass}`}
                          >
                            {usageInfo.label}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Input Controls by Data Type */}
                    <div>
                      {/* 1. INT QUOTA TYPE */}
                      {item.type === 'INT' && (
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            {isUnlimited ? (
                              <div className="w-full px-3 py-1.5 bg-[#125FE2]/8 border border-[#125FE2]/25 rounded-lg text-xs font-bold text-[#125FE2] flex items-center gap-1.5">
                                <InfinityIcon className="w-4 h-4 shrink-0" />
                                <span>Unlimited Quota</span>
                              </div>
                            ) : (
                              <div className="relative">
                                <input
                                  type="number"
                                  disabled={disabled}
                                  value={val}
                                  min="0"
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    if (raw === '-1') {
                                      handleEntitlementChange(
                                        item.key,
                                        UNLIMITED_VALUE
                                      );
                                      return;
                                    }
                                    const numVal = parseInt(raw, 10);
                                    handleEntitlementChange(
                                      item.key,
                                      isNaN(numVal) ? 0 : Math.max(0, numVal)
                                    );
                                  }}
                                  className="w-full pl-3 pr-16 py-1.5 text-xs font-bold text-slate-900 bg-white border border-slate-200/90 rounded-lg focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 disabled:bg-slate-100 disabled:text-slate-400 tabular-nums"
                                />
                                {isZeroBlocked ? (
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 pointer-events-none">
                                    <Ban className="w-3 h-3" />
                                    Blocked
                                  </span>
                                ) : (
                                  item.unit && (
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">
                                      {item.unit}
                                    </span>
                                  )
                                )}
                              </div>
                            )}
                          </div>

                          {/* Unlimited Pill Toggle Button */}
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              handleEntitlementChange(
                                item.key,
                                isUnlimited
                                  ? item.default > 0
                                    ? item.default
                                    : 1
                                  : UNLIMITED_VALUE
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all shrink-0 ${
                              isUnlimited
                                ? 'bg-[#125FE2] text-white border-[#125FE2] shadow-2xs'
                                : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900'
                            } ${
                              disabled
                                ? 'opacity-50 cursor-not-allowed'
                                : 'cursor-pointer'
                            }`}
                            title="Toggle unlimited quota (-1)"
                          >
                            <InfinityIcon className="w-3.5 h-3.5" />
                            <span>Unlimited</span>
                          </button>
                        </div>
                      )}

                      {/* 2. BOOLEAN FEATURE FLAG TYPE */}
                      {item.type === 'BOOLEAN' && (
                        <div
                          onClick={() => {
                            if (!disabled) {
                              handleEntitlementChange(item.key, !val);
                            }
                          }}
                          className={`flex items-center justify-between px-3 py-1.5 rounded-lg border transition-colors ${
                            val
                              ? 'bg-emerald-50/60 border-emerald-200/80'
                              : 'bg-white border-slate-200/80'
                          } ${
                            disabled
                              ? 'cursor-not-allowed'
                              : 'cursor-pointer hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`text-xs font-bold ${
                              val ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {val ? 'Unlocked / Enabled' : 'Locked / Disabled'}
                          </span>

                          <button
                            type="button"
                            disabled={disabled}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEntitlementChange(item.key, !val);
                            }}
                            className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                              val ? 'bg-[#125FE2]' : 'bg-slate-300'
                            } ${
                              disabled
                                ? 'opacity-50 cursor-not-allowed'
                                : 'cursor-pointer'
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                                val ? 'translate-x-4' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      )}

                      {/* 3. STRING_ARRAY CATALOG WHITELIST TYPE */}
                      {item.type === 'STRING_ARRAY' && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {(
                            item.catalog ||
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
                                className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border inline-flex items-center gap-1.5 transition-all ${
                                  isSelected
                                    ? 'bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/30 shadow-2xs'
                                    : 'bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900'
                                } ${
                                  disabled
                                    ? 'opacity-50 cursor-not-allowed'
                                    : 'cursor-pointer'
                                }`}
                              >
                                {isSelected && (
                                  <Check className="w-3 h-3 text-[#125FE2] stroke-[2.5]" />
                                )}
                                <span>{option.replace(/_/g, ' ')}</span>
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
    </div>
  );
};

export default EntitlementEditor;
```

---

### 2. `admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx`

```jsx
// admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  Check,
  AlertCircle,
  Sparkles,
  Lock,
  Percent,
  Search,
  Loader2,
  Building2,
  Mail,
  Layers,
  Sliders,
  Tag,
  Eye,
  Coins,
  Calendar,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { planSchema } from '../../../validations/superAdmin.validation';
import {
  DEFAULT_PLAN_FORM_VALUES,
  PLAN_TYPES,
  PLAN_VISIBILITIES,
  paiseToRupees,
} from '../plans.constants';
import { EntitlementEditor } from './EntitlementEditor';
import StyledSelect from '../../../components/common/StyledSelect';
import * as tenantApi from '../../../api/tenants';

const BASIC_TAB_FIELDS = new Set([
  'name',
  'description',
  'planType',
  'customTenantId',
  'visibility',
  'sortOrder',
  'badgeText',
  'monthlyPrice',
  'quarterlyPrice',
  'annualPrice',
  'originalPrice',
  'offerValidUntil',
  'hasTrial',
  'trialDays',
]);

const MODAL_TABS = [
  {
    id: 'BASIC',
    step: '01',
    label: 'Basic & Pricing Settings',
    icon: Coins,
  },
  {
    id: 'ENTITLEMENTS',
    step: '02',
    label: 'Entitlement Quotas & Features',
    icon: Sliders,
  },
];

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
  const [bannerError, setBannerError] = useState('');
  const [activeTab, setActiveTab] = useState('BASIC');
  const scrollBodyRef = useRef(null);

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
  const hadMonthlyPrice =
    isEditing &&
    editingPlan?.monthlyPrice !== null &&
    editingPlan?.monthlyPrice !== undefined;
  const hadQuarterlyPrice =
    isEditing &&
    editingPlan?.quarterlyPrice !== null &&
    editingPlan?.quarterlyPrice !== undefined;
  const hadAnnualPrice =
    isEditing &&
    editingPlan?.annualPrice !== null &&
    editingPlan?.annualPrice !== undefined;

  const planTypeOptions = useMemo(
    () =>
      Object.entries(PLAN_TYPES).map(([key, item]) => ({
        value: key,
        label: item.label,
        meta: key,
      })),
    []
  );

  const visibilityOptions = useMemo(
    () =>
      Object.entries(PLAN_VISIBILITIES).map(([key, item]) => ({
        value: key,
        label: item.label,
        meta: item.description,
      })),
    []
  );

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
        entitlements: editingPlan.entitlements
          ? { ...editingPlan.entitlements }
          : {},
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
    setBannerError('');
    setActiveTab('BASIC');
    setTenantQuery('');
    setTenantResults([]);
  }, [editingPlan, isOpen]);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  // Close tenant dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        tenantSearchRef.current &&
        !tenantSearchRef.current.contains(e.target)
      ) {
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
          res = await tenantApi.getTenants({
            search: tenantQuery.trim(),
            limit: 8,
          });
        } else if (
          tenantApi.default &&
          typeof tenantApi.default.getTenants === 'function'
        ) {
          res = await tenantApi.default.getTenants({
            search: tenantQuery.trim(),
            limit: 8,
          });
        }
        const list =
          res?.data || res?.tenants || (Array.isArray(res) ? res : []);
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

  // Calculate cycle discount percentages vs monthly
  const monthlyRupees = Number(formData.monthlyPrice) || 0;
  const quarterlyDiscount = useMemo(() => {
    if (monthlyRupees <= 0 || !formData.quarterlyPrice) return null;
    const base = monthlyRupees * 3;
    const current = Number(formData.quarterlyPrice);
    if (current <= 0 || isNaN(current)) return null;
    return Math.round(((base - current) / base) * 100);
  }, [monthlyRupees, formData.quarterlyPrice]);

  const annualDiscount = useMemo(() => {
    if (monthlyRupees <= 0 || !formData.annualPrice) return null;
    const base = monthlyRupees * 12;
    const current = Number(formData.annualPrice);
    if (current <= 0 || isNaN(current)) return null;
    return Math.round(((base - current) / base) * 100);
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
    if (bannerError) {
      setBannerError('');
    }
  };

  const handleSelectTenant = (tenant) => {
    setSelectedTenant(tenant);
    handleInputChange('customTenantId', tenant.id);
    setIsTenantDropdownOpen(false);
    setTenantQuery('');
  };

  const handleNextStep = () => {
    const stepErrors = {};
    if (!formData.name || !formData.name.trim()) {
      stepErrors.name = 'Plan name is required';
    }
    if (formData.planType === 'CUSTOM' && !formData.customTenantId) {
      stepErrors.customTenantId = 'Please select a target tenant for this Custom Plan';
    }
    if (
      formData.planType !== 'CUSTOM' &&
      (formData.monthlyPrice === null ||
        formData.monthlyPrice === undefined ||
        Number(formData.monthlyPrice) < 1)
    ) {
      stepErrors.monthlyPrice = 'Regular and Promo plans require a monthly price ≥ ₹1';
    }

    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      setBannerError('Please fix the highlighted basic settings before configuring entitlements.');
      return;
    }

    setErrors({});
    setBannerError('');
    setActiveTab('ENTITLEMENTS');
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();

    if (activeTab === 'BASIC') {
      handleNextStep();
      return;
    }

    try {
      setErrors({});
      setBannerError('');
      const payload = {
        ...formData,
        _isUpdate: isEditing,
      };

      // Native validator converts Rupees to Paise and strips immutable fields for updates
      const validated = await planSchema.validate(payload, {
        isUpdate: isEditing,
      });
      await onSave(validated);
    } catch (err) {
      if (err.name === 'ValidationError') {
        const validationErrors = {};
        let hasBasicError = false;

        if (Array.isArray(err.inner) && err.inner.length > 0) {
          err.inner.forEach((error) => {
            if (error.path) {
              validationErrors[error.path] = error.message;
              if (BASIC_TAB_FIELDS.has(error.path)) {
                hasBasicError = true;
              }
            }
          });
        } else if (err.path) {
          validationErrors[err.path] = err.message;
          if (BASIC_TAB_FIELDS.has(err.path)) {
            hasBasicError = true;
          }
        }

        setErrors(validationErrors);
        setBannerError(
          err.errors?.[0] || 'Please fix the highlighted validation errors.'
        );

        if (hasBasicError) {
          setActiveTab('BASIC');
        }
      }
    }
  };

  const basicStepComplete =
    Boolean(formData.name?.trim()) &&
    (formData.planType !== 'CUSTOM' || Boolean(formData.customTenantId));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={!loading ? onClose : undefined}
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px]"
      />

      {/* Locked-Height Modal Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-4xl h-[86vh] max-h-[780px] min-h-[540px] shrink-0 flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200/80 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 flex items-center justify-center text-[#125FE2] shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
                  {isClone
                    ? `Duplicate Plan: ${editingPlan.name.replace(' (Copy)', '')}`
                    : isEditing
                    ? `Edit Plan: ${editingPlan.name}`
                    : 'Create Subscription Plan'}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20">
                  Step {activeTab === 'BASIC' ? '1 of 2' : '2 of 2'}
                </span>
                {editLocked && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-md">
                    <Lock className="w-3 h-3" /> Edit Locked
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                Configure plan metadata, billing cycles, and V2 dynamic entitlement quotas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-50 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Recessed Step Switcher Bar */}
        <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-slate-200/80 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-xl border border-slate-200/80">
            {MODAL_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isCompleted =
                tab.id === 'BASIC' &&
                basicStepComplete &&
                activeTab === 'ENTITLEMENTS';

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'ENTITLEMENTS' && activeTab === 'BASIC') {
                      handleNextStep();
                    } else {
                      setBannerError('');
                      setActiveTab(tab.id);
                    }
                  }}
                  className={`relative flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                    isActive
                      ? 'bg-[#125FE2] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isCompleted
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : 'bg-slate-300/70 text-slate-600'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    ) : (
                      tab.step
                    )}
                  </span>
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.id === 'ENTITLEMENTS' && editLocked && (
                    <Lock
                      className={`w-3 h-3 shrink-0 ${
                        isActive ? 'text-white/80' : 'text-amber-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pinned Validation Error Banner */}
        {bannerError && (
          <div className="px-6 pt-3 bg-[#F8FAFC] shrink-0">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="flex-1">{bannerError}</span>
            </div>
          </div>
        )}

        {/* Scrollable Form Body */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 min-h-0 flex flex-col"
        >
          <div
            ref={scrollBodyRef}
            className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-6 bg-[#F8FAFC]"
          >
            {activeTab === 'BASIC' ? (
              <div className="space-y-4">
                {/* Active Subscriber Edit-Lock Notice */}
                {editLocked && (
                  <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-amber-900">
                    <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <p className="font-bold">
                        Active Subscribers Detected ({locks.liveSubscriptions || 0}{' '}
                        live, {locks.activeMandates || 0} mandates)
                      </p>
                      <p className="text-amber-800 text-[11px] mt-0.5 leading-relaxed">
                        Existing cycle prices and entitlement quotas are locked to protect live Razorpay subscriptions. You can still add unoffered billing cycles or update cosmetic fields, visibility, and trial settings.
                      </p>
                    </div>
                  </div>
                )}

                {/* Card 1: Plan Classification & Identity */}
                <div className="bg-white rounded-xl border border-slate-200/85 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <StyledSelect
                      label={
                        isEditing ? 'Plan Type (Immutable)' : 'Plan Type'
                      }
                      required
                      disabled={isEditing}
                      icon={Layers}
                      value={formData.planType}
                      onChange={(val) => handleInputChange('planType', val)}
                      options={planTypeOptions}
                    />

                    <StyledSelect
                      label="Visibility Mode"
                      required
                      disabled={formData.planType === 'CUSTOM'}
                      icon={Eye}
                      value={formData.visibility}
                      onChange={(val) => handleInputChange('visibility', val)}
                      options={visibilityOptions}
                    />

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Highlight Badge
                        </label>
                        <span className="text-[10px] font-medium text-slate-400">
                          Optional
                        </span>
                      </div>
                      <div className="relative">
                        <Tag className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          maxLength={28}
                          placeholder="e.g. Most Popular"
                          value={formData.badgeText || ''}
                          onChange={(e) =>
                            handleInputChange('badgeText', e.target.value)
                          }
                          className="w-full pl-10 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
                        />
                      </div>
                      {errors.badgeText && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.badgeText}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Custom Tenant Combobox (Only when CUSTOM planType is selected) */}
                  {formData.planType === 'CUSTOM' && (
                    <div
                      className="p-3.5 bg-violet-50/60 border border-violet-200/90 rounded-xl space-y-2.5"
                      ref={tenantSearchRef}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-violet-900 text-xs font-bold">
                          <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                          <span>
                            Dedicated Tenant Assignment{' '}
                            {isEditing && '(Immutable)'}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-violet-700">
                          Forced to Admin-Only visibility · ₹0 price allowed
                        </span>
                      </div>

                      {selectedTenant ? (
                        <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-violet-200/90 shadow-2xs">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-violet-500/10 border border-violet-500/20 text-violet-600 flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {selectedTenant.name}
                              </p>
                              <div className="flex items-center gap-2 text-[11px] text-slate-500 truncate">
                                {selectedTenant.email && (
                                  <span className="inline-flex items-center gap-1 truncate">
                                    <Mail className="w-3 h-3 text-slate-400" />
                                    {selectedTenant.email}
                                  </span>
                                )}
                                <span className="font-mono text-violet-600 text-[10px]">
                                  ID: {selectedTenant.id}
                                </span>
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
                              className="text-xs text-rose-600 hover:text-rose-700 font-bold px-2.5 py-1 rounded-lg hover:bg-rose-50 transition-colors shrink-0"
                            >
                              Change
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="relative">
                          <div className="relative flex items-center">
                            <Search className="w-4 h-4 text-violet-400 absolute left-3.5 pointer-events-none" />
                            <input
                              type="text"
                              placeholder="Search active tenant by organization name, email, or username..."
                              value={tenantQuery}
                              onChange={(e) => setTenantQuery(e.target.value)}
                              onFocus={() => {
                                if (tenantResults.length > 0)
                                  setIsTenantDropdownOpen(true);
                              }}
                              className="w-full pl-10 pr-9 py-2 text-xs font-semibold border border-violet-300 rounded-xl focus:outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-500/15 bg-white"
                            />
                            {tenantLoading && (
                              <Loader2 className="w-4 h-4 text-violet-500 animate-spin absolute right-3.5" />
                            )}
                          </div>

                          {isTenantDropdownOpen && tenantResults.length > 0 && (
                            <div className="absolute top-full left-0 right-0 mt-1.5 max-h-52 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200/90 z-30 divide-y divide-slate-100">
                              {tenantResults.map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => handleSelectTenant(t)}
                                  className="w-full text-left px-3.5 py-2.5 hover:bg-violet-50/70 flex items-center justify-between transition-colors"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <Building2 className="w-4 h-4 text-violet-600 shrink-0" />
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-slate-900 truncate">
                                        {t.name || t.companyName || 'Unnamed'}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        {t.email}
                                        {t.username && ` • @${t.username}`}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="font-mono text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded shrink-0 ml-2">
                                    {t.id}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {isTenantDropdownOpen &&
                            !tenantLoading &&
                            tenantQuery.trim().length >= 2 &&
                            tenantResults.length === 0 && (
                              <div className="absolute top-full left-0 right-0 mt-1.5 p-3 bg-white rounded-xl shadow-lg border border-slate-200 z-30 text-center text-xs text-slate-500">
                                No matching tenants found.
                              </div>
                            )}
                        </div>
                      )}

                      {errors.customTenantId && (
                        <p className="text-[11px] font-semibold text-rose-600">
                          {errors.customTenantId}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Plan Name & Sort Order */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                    <div className="sm:col-span-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Plan Name <span className="text-rose-500">*</span>
                        </label>
                        <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                          {(formData.name || '').length}/50
                        </span>
                      </div>
                      <input
                        type="text"
                        maxLength={50}
                        placeholder="e.g. Growth Plan"
                        value={formData.name}
                        onChange={(e) =>
                          handleInputChange('name', e.target.value)
                        }
                        className={`w-full px-3.5 py-2 bg-[#F8FAFC] border rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:ring-2 transition-all ${
                          errors.name
                            ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15'
                            : 'border-slate-200/90 focus:border-[#125FE2] focus:ring-[#125FE2]/15'
                        }`}
                      />
                      {errors.name && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.name}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Sort Order
                        </label>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max="999"
                        value={formData.sortOrder}
                        onChange={(e) =>
                          handleInputChange(
                            'sortOrder',
                            parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Plan Description
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                        Optional · {(formData.description || '').length}/200
                      </span>
                    </div>
                    <textarea
                      rows="2"
                      maxLength={200}
                      placeholder="Concise summary of who this plan is built for..."
                      value={formData.description || ''}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                      className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all resize-none"
                    />
                  </div>
                </div>

                {/* Card 2: Pricing Cycles & Promotional Offer */}
                <div className="bg-white rounded-xl border border-slate-200/85 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Coins className="w-4 h-4 text-[#125FE2]" />
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                        Billing Cycles (INR ₹)
                      </h4>
                    </div>
                    <span className="text-[11px] font-medium text-slate-400">
                      Entered in Rupees · Stored in integer Paise
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {/* Monthly Price */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Monthly Price <span className="text-rose-500">*</span>
                        </label>
                        {hadMonthlyPrice && editLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 font-bold">
                            <Lock className="w-2.5 h-2.5" /> Locked
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={hadMonthlyPrice && editLocked}
                          value={formData.monthlyPrice}
                          onChange={(e) =>
                            handleInputChange(
                              'monthlyPrice',
                              e.target.value === ''
                                ? 0
                                : parseFloat(e.target.value)
                            )
                          }
                          className={`w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 transition-all disabled:bg-slate-100 disabled:text-slate-400 tabular-nums ${
                            errors.monthlyPrice
                              ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-500/15'
                              : 'border-slate-200/90 focus:border-[#125FE2] focus:ring-[#125FE2]/15'
                          }`}
                        />
                      </div>
                      {errors.monthlyPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.monthlyPrice}
                        </p>
                      )}
                    </div>

                    {/* Quarterly Price */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Quarterly (3 Mo)
                        </label>
                        {hadQuarterlyPrice && editLocked ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 font-bold">
                            <Lock className="w-2.5 h-2.5" /> Locked
                          </span>
                        ) : !hadQuarterlyPrice && editLocked ? (
                          <span className="text-[10px] text-emerald-600 font-bold">
                            + New Allowed
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-slate-400">
                            Optional
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={hadQuarterlyPrice && editLocked}
                          placeholder="Unoffered"
                          value={formData.quarterlyPrice ?? ''}
                          onChange={(e) =>
                            handleInputChange(
                              'quarterlyPrice',
                              e.target.value === ''
                                ? null
                                : parseFloat(e.target.value)
                            )
                          }
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tabular-nums"
                        />
                      </div>
                      {quarterlyDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <Percent className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span
                            className={
                              quarterlyDiscount > 0
                                ? 'text-emerald-700 font-bold'
                                : 'text-slate-400'
                            }
                          >
                            {quarterlyDiscount > 0
                              ? `${quarterlyDiscount}% savings vs monthly`
                              : 'No discount vs monthly'}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Annual Price */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Annual (12 Mo)
                        </label>
                        {hadAnnualPrice && editLocked ? (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-700 font-bold">
                            <Lock className="w-2.5 h-2.5" /> Locked
                          </span>
                        ) : !hadAnnualPrice && editLocked ? (
                          <span className="text-[10px] text-emerald-600 font-bold">
                            + New Allowed
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-slate-400">
                            Optional
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={hadAnnualPrice && editLocked}
                          placeholder="Unoffered"
                          value={formData.annualPrice ?? ''}
                          onChange={(e) =>
                            handleInputChange(
                              'annualPrice',
                              e.target.value === ''
                                ? null
                                : parseFloat(e.target.value)
                            )
                          }
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tabular-nums"
                        />
                      </div>
                      {annualDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <Percent className="w-3 h-3 text-emerald-600 shrink-0" />
                          <span
                            className={
                              annualDiscount > 0
                                ? 'text-emerald-700 font-bold'
                                : 'text-slate-400'
                            }
                          >
                            {annualDiscount > 0
                              ? `${annualDiscount}% savings vs monthly`
                              : 'No discount vs monthly'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Strikethrough Price & Offer Valid Until */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-3 border-t border-slate-100">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Strikethrough Price (MRP)
                        </label>
                        <span className="text-[10px] font-medium text-slate-400">
                          Optional · &gt; Monthly Price
                        </span>
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="e.g. 2999"
                          value={formData.originalPrice ?? ''}
                          onChange={(e) =>
                            handleInputChange(
                              'originalPrice',
                              e.target.value === ''
                                ? null
                                : parseFloat(e.target.value)
                            )
                          }
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all tabular-nums"
                        />
                      </div>
                      {errors.originalPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.originalPrice}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Offer Valid Until
                        </label>
                        <span className="text-[10px] font-medium text-slate-400">
                          Optional expiry timestamp
                        </span>
                      </div>
                      <div className="relative">
                        <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="datetime-local"
                          value={formData.offerValidUntil || ''}
                          onChange={(e) =>
                            handleInputChange(
                              'offerValidUntil',
                              e.target.value || null
                            )
                          }
                          className="w-full pl-10 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-semibold text-slate-900 focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
                        />
                      </div>
                      {errors.offerValidUntil && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.offerValidUntil}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card 3: Free Trial Settings */}
                {formData.planType !== 'CUSTOM' && (
                  <div className="bg-white rounded-xl border border-slate-200/85 shadow-[0_1px_3px_rgba(15,23,42,0.03)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          handleInputChange('hasTrial', !formData.hasTrial)
                        }
                        className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none cursor-pointer ${
                          formData.hasTrial ? 'bg-[#125FE2]' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                            formData.hasTrial
                              ? 'translate-x-4'
                              : 'translate-x-0'
                          }`}
                        />
                      </button>
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Include Free Trial Period
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Allow new tenants to test plan capabilities before billing starts
                        </p>
                      </div>
                    </div>

                    {formData.hasTrial && (
                      <div className="flex items-center gap-2 sm:pl-4 sm:border-l sm:border-slate-200/80">
                        <span className="text-xs font-semibold text-slate-600">
                          Trial Length:
                        </span>
                        <input
                          type="number"
                          min="1"
                          max="365"
                          value={formData.trialDays}
                          onChange={(e) =>
                            handleInputChange(
                              'trialDays',
                              Math.min(
                                365,
                                Math.max(1, parseInt(e.target.value, 10) || 14)
                              )
                            )
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-bold bg-[#F8FAFC] border border-[#125FE2]/40 rounded-lg text-center text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125FE2]/15 tabular-nums"
                        />
                        <span className="text-xs font-semibold text-slate-500">
                          Days
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <EntitlementEditor
                entitlements={formData.entitlements}
                onChange={(updated) =>
                  handleInputChange('entitlements', updated)
                }
                registry={registry}
                disabled={editLocked}
              />
            )}
          </div>

          {/* Sticky Modal Footer */}
          <div className="px-6 py-3.5 bg-white border-t border-slate-200/80 flex items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-medium text-slate-500">
              {activeTab === 'BASIC' ? (
                <span>Step 1 of 2 — Plan Identity & Billing Cycles</span>
              ) : (
                <span>
                  Step 2 of 2 — V2 Entitlement Engine (
                  {Object.keys(formData.entitlements || {}).length} custom
                  overrides set)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {activeTab === 'ENTITLEMENTS' ? (
                <button
                  type="button"
                  onClick={() => {
                    setBannerError('');
                    setActiveTab('BASIC');
                  }}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200/90 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-4 py-2 rounded-xl border border-slate-200/90 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
                >
                  Cancel
                </button>
              )}

              {activeTab === 'BASIC' ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#125FE2] hover:bg-[#0f4fc0] text-white text-xs font-bold shadow-sm transition-all"
                >
                  <span>Configure Entitlements</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#125FE2] hover:bg-[#0f4fc0] text-white text-xs font-bold shadow-sm transition-all disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Saving Plan...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>
                        {isClone
                          ? 'Create Cloned Plan'
                          : isEditing
                          ? 'Update Plan'
                          : 'Create Plan'}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default PlanFormModal;
```
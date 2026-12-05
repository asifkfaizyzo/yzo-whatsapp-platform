// admin-web/src/pages/SubscriptionPlans/modals/AddOnFormModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faBoxesStacked,
  faInfoCircle,
  faLock,
  faCheck,
  faArrowRight,
  faArrowLeft,
  faLayerGroup,
  faSlidersH,
  faKey,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';
import StyledSelect from '../../../components/common/StyledSelect';
import {
  DEFAULT_ADDON_FORM_VALUES,
  ADDON_ENTITLEMENT_CATALOG,
  slugify,
  paiseToRupees,
  formatRupees,
} from '../plans.constants';

const WIZARD_STEPS = [
  { id: 1, label: 'Identity & Pricing', icon: faBoxesStacked },
  { id: 2, label: 'Entitlement Target', icon: faSlidersH },
  { id: 3, label: 'Allowed Base Plans', icon: faLayerGroup },
];

const TYPE_OPTIONS = [
  { value: 'RECURRING', label: 'Recurring Add-On (Periodic renewal)' },
  { value: 'ONE_TIME_TOPUP', label: 'One-Time Top-Up (Consumable credit balance)' },
];

const RECURRING_CYCLE_OPTIONS = [
  { value: 'MONTHLY', label: 'Monthly (/mo)' },
  { value: 'QUARTERLY', label: 'Quarterly (/quarter)' },
  { value: 'ANNUAL', label: 'Annual (/year)' },
];

export default function AddOnFormModal({
  isOpen,
  onClose,
  onSave,
  editingAddOn = null,
  availablePlans = [],
  loading = false,
}) {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState(DEFAULT_ADDON_FORM_VALUES);
  const [errors, setErrors] = useState({});
  const [hasManuallyEditedKey, setHasManuallyEditedKey] = useState(false);

  const isUpdate = Boolean(editingAddOn?.id);
  const isLocked = Boolean(editingAddOn?.locks?.editLocked || editingAddOn?.isLocked);

  // Initialize or reset form
  useEffect(() => {
    if (editingAddOn) {
      setFormData({
        name: editingAddOn.name || '',
        key: editingAddOn.key || '',
        description: editingAddOn.description || '',
        type: editingAddOn.type || 'RECURRING',
        billingCycle: editingAddOn.billingCycle || 'MONTHLY',
        price: paiseToRupees(editingAddOn.price) ?? 0,
        sortOrder: editingAddOn.sortOrder ?? 0,
        entitlementKey: editingAddOn.entitlementKey || 'maxAgents',
        entitlementValue: editingAddOn.entitlementValue ?? 1,
        planIds: Array.isArray(editingAddOn.linkedPlans)
          ? editingAddOn.linkedPlans.map((p) => p.id)
          : Array.isArray(editingAddOn.planIds)
          ? [...editingAddOn.planIds]
          : [],
      });
      setHasManuallyEditedKey(true);
    } else {
      setFormData(DEFAULT_ADDON_FORM_VALUES);
      setHasManuallyEditedKey(false);
    }
    setCurrentStep(1);
    setErrors({});
  }, [editingAddOn, isOpen]);

  if (!isOpen) return null;

  // Selected entitlement metadata from catalog
  const selectedMeta = ADDON_ENTITLEMENT_CATALOG.find(
    (item) => item.key === formData.entitlementKey
  ) || null;

  // Entitlement options filtered by selected add-on type
  const availableEntitlementOptions = ADDON_ENTITLEMENT_CATALOG.filter((item) => {
    if (formData.type === 'ONE_TIME_TOPUP') {
      return item.type === 'INT' && item.usage === 'METERED';
    }
    return true;
  }).map((item) => ({
    value: item.key,
    label: `${item.label} [${item.category}]`,
  }));

  const handleChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      // Auto-slugify key from name if creating and key has not been manually touched
      if (field === 'name' && !isUpdate && !hasManuallyEditedKey) {
        next.key = slugify(value);
      }
      return next;
    });

    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleTypeChange = (newType) => {
    const val = typeof newType === 'object' && newType !== null ? newType.value : newType;
    setFormData((prev) => {
      const next = { ...prev, type: val };
      if (val === 'ONE_TIME_TOPUP') {
        next.billingCycle = 'ONE_TIME';
        // Auto-switch to a metered entitlement if current is static
        const currentIsMetered = ADDON_ENTITLEMENT_CATALOG.some(
          (e) => e.key === prev.entitlementKey && e.type === 'INT' && e.usage === 'METERED'
        );
        if (!currentIsMetered) {
          next.entitlementKey = 'maxBroadcasts';
          next.entitlementValue = 5000;
        }
      } else if (prev.billingCycle === 'ONE_TIME') {
        next.billingCycle = 'MONTHLY';
      }
      return next;
    });
  };

  const handleEntitlementKeyChange = (newKey) => {
    const key = typeof newKey === 'object' && newKey !== null ? newKey.value : newKey;
    const meta = ADDON_ENTITLEMENT_CATALOG.find((m) => m.key === key);
    setFormData((prev) => ({
      ...prev,
      entitlementKey: key,
      entitlementValue: meta?.type === 'BOOLEAN' ? true : meta?.defaultIncrement ?? 1,
    }));
  };

  const handleTogglePlan = (planId) => {
    setFormData((prev) => {
      const exists = prev.planIds.includes(planId);
      const nextPlanIds = exists
        ? prev.planIds.filter((id) => id !== planId)
        : [...prev.planIds, planId];
      return { ...prev, planIds: nextPlanIds };
    });
  };

  const handleSelectAllPlans = () => {
    setFormData((prev) => ({
      ...prev,
      planIds: availablePlans.map((p) => p.id),
    }));
  };

  const handleClearAllPlans = () => {
    setFormData((prev) => ({
      ...prev,
      planIds: [],
    }));
  };

  // Step validation
  const validateStep = (step) => {
    const errs = {};
    if (step === 1) {
      if (!formData.name.trim()) {
        errs.name = 'Add-on name is required';
      } else if (formData.name.trim().length < 2) {
        errs.name = 'Must be at least 2 characters';
      }

      if (!isUpdate) {
        const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
        if (!formData.key.trim()) {
          errs.key = 'Unique key is required';
        } else if (formData.key.trim().length < 3) {
          errs.key = 'Key must be at least 3 characters';
        } else if (!slugRegex.test(formData.key.trim())) {
          errs.key = 'Must be lowercase letters, numbers, and hyphens (e.g. extra-seats)';
        }
      }

      if (!isLocked) {
        const priceNum = Number(formData.price);
        if (isNaN(priceNum) || priceNum < 1) {
          errs.price = 'Price must be at least ₹1';
        }
      }
    }

    if (step === 2) {
      if (!formData.entitlementKey) {
        errs.entitlementKey = 'Please select an entitlement to boost';
      }
      if (selectedMeta?.type === 'INT') {
        const num = Number(formData.entitlementValue);
        if (isNaN(num) || !Number.isInteger(num) || num < 1) {
          errs.entitlementValue = 'Increment value must be a whole number >= 1';
        }
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, 3));
    }
  };

  const handleBack = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateStep(1)) {
      setCurrentStep(1);
      return;
    }
    if (!validateStep(2)) {
      setCurrentStep(2);
      return;
    }
    onSave(formData);
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          role="dialog"
          aria-modal="true"
          className="relative flex flex-col w-full max-w-2xl max-h-[92vh] rounded-2xl bg-[#F8FAFC] shadow-2xl border border-slate-200/80 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-5 sm:px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF2FE] text-[#125FE2] shadow-xs">
                <FontAwesomeIcon icon={faBoxesStacked} className="text-lg" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                  {isUpdate ? 'Edit Add-On / Top-Up Pack' : 'Create New Add-On / Top-Up Pack'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure pricing, quota increment, and allowed subscription plans
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus:outline-hidden"
            >
              <FontAwesomeIcon icon={faTimes} className="text-sm" />
            </button>
          </div>

          {/* Wizard Step Navigation (Recessed Pill Dock) */}
          <div className="border-b border-slate-200/80 bg-white px-4 sm:px-6 py-2.5">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F4F7FB] p-1 border border-slate-200/70 text-xs">
              {WIZARD_STEPS.map((step) => {
                const isActive = currentStep === step.id;
                const isCompleted = currentStep > step.id;
                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => {
                      if (validateStep(currentStep)) setCurrentStep(step.id);
                    }}
                    className={`relative flex items-center justify-center gap-2 rounded-lg py-1.5 px-2 text-xs font-semibold transition-colors duration-150 ${
                      isActive
                        ? 'text-white'
                        : isCompleted
                        ? 'text-slate-700 hover:text-slate-900'
                        : 'text-slate-400'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="addonFormStepPill"
                        className="absolute inset-0 rounded-lg bg-[#125FE2] shadow-xs"
                        transition={{ type: 'spring', stiffness: 500, damping: 35 }}
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5 truncate">
                      <FontAwesomeIcon
                        icon={isCompleted ? faCheck : step.icon}
                        className={`text-xs ${
                          isActive ? 'text-white' : isCompleted ? 'text-[#125FE2]' : 'text-slate-400'
                        }`}
                      />
                      <span className="hidden sm:inline">{step.label}</span>
                      <span className="sm:hidden">Step {step.id}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Edit-Lock Warning Banner */}
          {isLocked && (
            <div className="flex items-start gap-2.5 border-b border-amber-200/80 bg-amber-50 px-5 sm:px-6 py-2.5 text-xs text-amber-900">
              <FontAwesomeIcon icon={faLock} className="mt-0.5 text-amber-700 text-xs" />
              <div>
                <p className="font-semibold">Add-On Pricing & Entitlements Locked</p>
                <p className="text-amber-800/90 leading-relaxed mt-0.5">
                  Active tenant subscriptions or AutoPay mandates hold this add-on. Pricing, type, billing cycle, and entitlement quota cannot be modified. Plan linking and metadata remain editable.
                </p>
              </div>
            </div>
          )}

          {/* Modal Form Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {/* STEP 1: Identity & Pricing */}
            {currentStep === 1 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] animate-in fade-in duration-150">
                {/* Name */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Add-On Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder="e.g. Extra 5 Team Members, 10,000 WhatsApp Credits"
                    className={`w-full rounded-xl border px-3.5 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden transition-colors ${
                      errors.name
                        ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                        : 'border-slate-200/80 bg-[#F8FAFC] focus:border-[#125FE2] focus:bg-white'
                    }`}
                  />
                  {errors.name && <p className="mt-1 text-xs text-red-500 font-medium">{errors.name}</p>}
                </div>

                {/* Unique Key (Slug) */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Unique Slug Key <span className="text-red-500">*</span>
                    {isUpdate && <FontAwesomeIcon icon={faLock} className="text-xs text-slate-400 ml-1.5" />}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                      <FontAwesomeIcon icon={faKey} />
                    </span>
                    <input
                      type="text"
                      disabled={isUpdate}
                      value={formData.key}
                      onChange={(e) => {
                        setHasManuallyEditedKey(true);
                        handleChange('key', slugify(e.target.value));
                      }}
                      placeholder="e.g. extra-agent-seat, topup-10k-broadcasts"
                      className={`w-full rounded-xl border pl-9 pr-3.5 py-2 text-xs font-mono font-medium text-slate-900 transition-colors ${
                        isUpdate
                          ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                          : errors.key
                          ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                          : 'border-slate-200/80 bg-[#F8FAFC] focus:border-[#125FE2] focus:bg-white'
                      }`}
                    />
                  </div>
                  {errors.key && <p className="mt-1 text-xs text-red-500 font-medium">{errors.key}</p>}
                  <p className="mt-1 text-[11px] text-slate-400">
                    {isUpdate
                      ? 'Unique identifier is immutable once created.'
                      : 'System identifier slug used for billing and API references.'}
                  </p>
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={formData.description}
                    onChange={(e) => handleChange('description', e.target.value)}
                    placeholder="Explain what this add-on or top-up pack delivers..."
                    className="w-full rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#125FE2] focus:bg-white focus:outline-hidden transition-colors"
                  />
                </div>

                {/* Type & Billing Cycle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Type {isUpdate && <FontAwesomeIcon icon={faLock} className="text-xs text-slate-400 ml-1" />}
                    </label>
                    <StyledSelect
                      options={TYPE_OPTIONS}
                      value={formData.type}
                      disabled={isUpdate}
                      onChange={handleTypeChange}
                      highlightActive={false}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Billing Cycle {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                    </label>
                    {formData.type === 'ONE_TIME_TOPUP' ? (
                      <input
                        type="text"
                        disabled
                        value="One-Time (Non-renewing)"
                        className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-500"
                      />
                    ) : (
                      <StyledSelect
                        options={RECURRING_CYCLE_OPTIONS}
                        value={formData.billingCycle}
                        disabled={isLocked}
                        onChange={(val) => {
                          const cycle = typeof val === 'object' && val !== null ? val.value : val;
                          handleChange('billingCycle', cycle);
                        }}
                        highlightActive={false}
                      />
                    )}
                  </div>
                </div>

                {/* Price & Sort Order */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Price (₹ INR) <span className="text-red-500">*</span>
                      {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                        ₹
                      </span>
                      <input
                        type="number"
                        min="1"
                        disabled={isLocked}
                        value={formData.price}
                        onChange={(e) => handleChange('price', e.target.value)}
                        placeholder="e.g. 499"
                        className={`w-full rounded-xl border pl-8 pr-3.5 py-2 text-xs font-bold text-slate-900 tnum transition-colors ${
                          isLocked
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : errors.price
                            ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                            : 'border-slate-200/80 bg-[#F8FAFC] focus:border-[#125FE2] focus:bg-white'
                        }`}
                      />
                    </div>
                    {errors.price && <p className="mt-1 text-xs text-red-500 font-medium">{errors.price}</p>}
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                      Sort Order
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={formData.sortOrder}
                      onChange={(e) => handleChange('sortOrder', e.target.value)}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2 text-xs font-medium text-slate-900 tnum focus:border-[#125FE2] focus:bg-white focus:outline-hidden transition-colors"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Entitlement Target */}
            {currentStep === 2 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] animate-in fade-in duration-150">
                <div className="rounded-xl border border-[#BFDBFE]/80 bg-[#EBF2FE]/60 p-3.5 text-xs text-[#1E40AF]">
                  <p className="font-semibold flex items-center gap-1.5">
                    <FontAwesomeIcon icon={faInfoCircle} className="text-xs" />
                    Entitlement Delta Mapping
                  </p>
                  <p className="mt-1 text-xs text-[#1E40AF]/90 leading-relaxed">
                    {formData.type === 'ONE_TIME_TOPUP'
                      ? 'Top-up packs add consumable bonus credits to metered quotas (e.g. broadcasts, campaigns, AI credits).'
                      : 'Recurring add-ons boost plan limits each cycle or unlock specialized feature flags.'}
                  </p>
                </div>

                {/* Target Entitlement Select */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Target Entitlement <span className="text-red-500">*</span>
                    {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                  </label>
                  <StyledSelect
                    options={availableEntitlementOptions}
                    value={formData.entitlementKey}
                    disabled={isLocked}
                    onChange={handleEntitlementKeyChange}
                    highlightActive={false}
                  />
                  {errors.entitlementKey && (
                    <p className="mt-1 text-xs text-red-500 font-medium">{errors.entitlementKey}</p>
                  )}
                </div>

                {/* Value Input based on entitlement type */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    {selectedMeta?.type === 'BOOLEAN' ? 'Feature Access' : `Increment Value (${selectedMeta?.unit || 'units'})`}
                    <span className="text-red-500">*</span>
                    {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                  </label>

                  {selectedMeta?.type === 'BOOLEAN' ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3 text-xs">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 font-bold text-xs">
                        <FontAwesomeIcon icon={faCheck} />
                      </span>
                      <span className="font-semibold text-slate-700">
                        Enables feature flag: <span className="text-slate-900">{selectedMeta?.label}</span>
                      </span>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="number"
                        min="1"
                        disabled={isLocked}
                        value={formData.entitlementValue}
                        onChange={(e) => handleChange('entitlementValue', e.target.value)}
                        placeholder="e.g. 5"
                        className={`w-full rounded-xl border px-3.5 py-2 text-xs font-bold text-slate-900 tnum transition-colors ${
                          isLocked
                            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
                            : errors.entitlementValue
                            ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                            : 'border-slate-200/80 bg-[#F8FAFC] focus:border-[#125FE2] focus:bg-white'
                        }`}
                      />
                      {selectedMeta?.unit && (
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                          {selectedMeta.unit}
                        </span>
                      )}
                    </div>
                  )}
                  {errors.entitlementValue && (
                    <p className="mt-1 text-xs text-red-500 font-medium">{errors.entitlementValue}</p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 3: Allowed Base Plans */}
            {currentStep === 3 && (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Allowed Subscription Plans (<span className="tnum">{formData.planIds.length}</span>/<span className="tnum">{availablePlans.length}</span>)
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tenants can only discover and purchase this add-on if their active plan is checked below.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllPlans}
                      className="text-xs font-semibold text-[#125FE2] hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={handleClearAllPlans}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-700 hover:underline"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {availablePlans.length === 0 ? (
                  <p className="text-xs text-slate-400 italic text-center py-6">
                    No subscription plans found in system.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                    {availablePlans.map((plan) => {
                      const isChecked = formData.planIds.includes(plan.id);
                      return (
                        <label
                          key={plan.id}
                          className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition select-none ${
                            isChecked
                              ? 'border-[#125FE2] bg-[#EBF2FE]/40'
                              : 'border-slate-200/80 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleTogglePlan(plan.id)}
                            className="mt-0.5 h-4 w-4 rounded-md border-slate-300 text-[#125FE2] focus:ring-[#125FE2]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {plan.name}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500 shrink-0 tnum">
                                {formatRupees(plan.monthlyPrice)}/mo
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 uppercase tracking-wide font-medium mt-0.5">
                              {plan.planType || 'REGULAR'}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </form>

          {/* Modal Footer Controls */}
          <div className="flex items-center justify-between border-t border-slate-200/80 bg-white px-5 sm:px-6 py-3.5">
            <button
              type="button"
              onClick={currentStep === 1 ? onClose : handleBack}
              className="btn-secondary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-2"
            >
              {currentStep > 1 && <FontAwesomeIcon icon={faArrowLeft} className="text-xs" />}
              <span>{currentStep === 1 ? 'Cancel' : 'Previous Step'}</span>
            </button>

            <div className="flex items-center gap-2">
              {currentStep < 3 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="btn-primary h-9 px-5 text-xs rounded-xl inline-flex items-center gap-2"
                >
                  <span>Continue</span>
                  <FontAwesomeIcon icon={faArrowRight} className="text-xs" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={loading}
                  className="btn-primary h-9 px-5 text-xs rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <FontAwesomeIcon icon={faSpinner} spin className="text-xs" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <FontAwesomeIcon icon={faCheck} className="text-xs" />
                      <span>{isUpdate ? 'Update Add-On' : 'Create Add-On'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
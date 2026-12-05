// admin-web/src/pages/SubscriptionPlans/modals/AddOnFormModal.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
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
  faRotate,
  faBolt,
  faSpinner,
} from '@fortawesome/free-solid-svg-icons';
import StyledSelect from '../../../components/common/StyledSelect';
import {
  DEFAULT_ADDON_FORM_VALUES,
  ADDON_TYPES,
  ADDON_CYCLES,
  paiseToRupees,
  formatRupees,
} from '../plans.constants';

const WIZARD_STEPS = [
  { id: 1, label: 'Identity & Pricing', icon: faBoxesStacked },
  { id: 2, label: 'Entitlements Delta', icon: faSlidersH },
  { id: 3, label: 'Allowed Base Plans', icon: faLayerGroup },
];

const TYPE_OPTIONS = [
  { value: 'RECURRING', label: 'Recurring Add-On (Periodic renewal)' },
  { value: 'ONE_TIME', label: 'One-Time Top-Up (Consumable balance)' },
];

const CYCLE_OPTIONS = [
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

  const isUpdate = Boolean(editingAddOn?.id);
  const isLocked = Boolean(editingAddOn?.isLocked);

  // Initialize or reset form
  useEffect(() => {
    if (editingAddOn) {
      setFormData({
        name: editingAddOn.name || '',
        description: editingAddOn.description || '',
        type: editingAddOn.type || 'RECURRING',
        billingCycle: editingAddOn.billingCycle || 'MONTHLY',
        price: paiseToRupees(editingAddOn.price) ?? 0,
        sortOrder: editingAddOn.sortOrder ?? 0,
        entitlements: editingAddOn.entitlements ? { ...editingAddOn.entitlements } : {},
        planIds: Array.isArray(editingAddOn.linkedPlans)
          ? editingAddOn.linkedPlans.map((p) => p.id)
          : Array.isArray(editingAddOn.planIds)
          ? [...editingAddOn.planIds]
          : [],
      });
    } else {
      setFormData(DEFAULT_ADDON_FORM_VALUES);
    }
    setCurrentStep(1);
    setErrors({});
  }, [editingAddOn, isOpen]);

  if (!isOpen) return null;

  // Input change handlers
  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleEntitlementChange = (key, rawValue) => {
    const val = rawValue === '' ? null : Number(rawValue);
    setFormData((prev) => ({
      ...prev,
      entitlements: {
        ...prev.entitlements,
        [key]: val,
      },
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
      if (!formData.name.trim()) errs.name = 'Add-on name is required';
      else if (formData.name.trim().length < 2) errs.name = 'Must be at least 2 characters';

      if (!isLocked) {
        const priceNum = Number(formData.price);
        if (isNaN(priceNum) || priceNum < 1) errs.price = 'Price must be at least ₹1';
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
    onSave(formData);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex flex-col w-full max-w-2xl max-h-[92vh] rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EBF2FE] text-[#125FE2]">
              <FontAwesomeIcon icon={faBoxesStacked} className="text-lg" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">
                {isUpdate ? 'Edit Add-On / Top-Up' : 'Create New Add-On / Top-Up'}
              </h2>
              <p className="text-xs text-gray-500">
                Configure pricing, quota increments, and allowed subscription plans
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 focus:outline-hidden"
          >
            <FontAwesomeIcon icon={faTimes} className="text-sm" />
          </button>
        </div>

        {/* Wizard Step Navigation */}
        <div className="grid grid-cols-3 border-b border-gray-200 bg-slate-50/70 p-2 text-xs font-semibold">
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
                className={`flex items-center justify-center gap-2 rounded-xl py-2 px-3 transition ${
                  isActive
                    ? 'bg-white text-[#125FE2] shadow-xs'
                    : isCompleted
                    ? 'text-gray-700 hover:bg-white/60'
                    : 'text-gray-400'
                }`}
              >
                <FontAwesomeIcon
                  icon={isCompleted ? faCheck : step.icon}
                  className={`text-xs ${isActive || isCompleted ? 'text-[#125FE2]' : 'text-gray-400'}`}
                />
                <span className="hidden sm:inline">{step.label}</span>
                <span className="sm:hidden">{step.id}</span>
              </button>
            );
          })}
        </div>

        {/* Edit-Lock Warning Banner */}
        {isLocked && (
          <div className="flex items-start gap-2.5 border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-xs text-amber-900">
            <FontAwesomeIcon icon={faLock} className="mt-0.5 text-amber-700" />
            <div>
              <p className="font-semibold">Add-On Configuration Edit-Locked</p>
              <p className="text-amber-800/90 leading-relaxed">
                Active tenant subscriptions hold this add-on. Pricing, type, cycle, and quota increments cannot be modified. Plan links and metadata remain fully editable.
              </p>
            </div>
          </div>
        )}

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          {/* STEP 1: Identity & Pricing */}
          {currentStep === 1 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                  Add-On Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  placeholder="e.g. Extra 5 Team Members, 10,000 WhatsApp Credits"
                  className={`w-full rounded-xl border px-3.5 py-2 text-xs font-medium text-gray-900 placeholder:text-gray-400 focus:outline-hidden transition ${
                    errors.name
                      ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                      : 'border-gray-200 bg-slate-50/50 focus:border-[#125FE2] focus:bg-white'
                  }`}
                />
                {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => handleChange('description', e.target.value)}
                  placeholder="Explain what this add-on or top-up pack delivers..."
                  className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 placeholder:text-gray-400 focus:border-[#125FE2] focus:bg-white focus:outline-hidden transition"
                />
              </div>

              {/* Add-On Type & Billing Cycle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    Type {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                  </label>
                  <StyledSelect
                    options={TYPE_OPTIONS}
                    value={formData.type}
                    disabled={isLocked}
                    onChange={(val) => {
                      const nextType = typeof val === 'object' && val !== null ? val.value : val;
                      handleChange('type', nextType);
                      if (nextType === 'ONE_TIME') {
                        handleChange('billingCycle', 'ONE_OFF');
                      } else if (formData.billingCycle === 'ONE_OFF') {
                        handleChange('billingCycle', 'MONTHLY');
                      }
                    }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    Billing Cycle {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                  </label>
                  {formData.type === 'ONE_TIME' ? (
                    <input
                      type="text"
                      disabled
                      value="One-Off Charge"
                      className="w-full rounded-xl border border-gray-200 bg-gray-100 px-3.5 py-2 text-xs font-medium text-gray-500"
                    />
                  ) : (
                    <StyledSelect
                      options={CYCLE_OPTIONS}
                      value={formData.billingCycle}
                      disabled={isLocked}
                      onChange={(val) => {
                        const cycle = typeof val === 'object' && val !== null ? val.value : val;
                        handleChange('billingCycle', cycle);
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Price & Sort Order */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    Price (₹ INR) <span className="text-red-500">*</span>
                    {isLocked && <FontAwesomeIcon icon={faLock} className="text-xs text-amber-600 ml-1" />}
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-500">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="1"
                      disabled={isLocked}
                      value={formData.price}
                      onChange={(e) => handleChange('price', e.target.value)}
                      placeholder="e.g. 499"
                      className={`w-full rounded-xl border pl-8 pr-3.5 py-2 text-xs font-bold text-gray-900 transition ${
                        isLocked
                          ? 'border-gray-200 bg-gray-100 text-gray-500 cursor-not-allowed'
                          : errors.price
                          ? 'border-red-400 bg-red-50/20 focus:border-red-500'
                          : 'border-gray-200 bg-slate-50/50 focus:border-[#125FE2] focus:bg-white'
                      }`}
                    />
                  </div>
                  {errors.price && <p className="mt-1 text-xs text-red-500">{errors.price}</p>}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.sortOrder}
                    onChange={(e) => handleChange('sortOrder', e.target.value)}
                    placeholder="0"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 focus:border-[#125FE2] focus:bg-white focus:outline-hidden transition"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Entitlements Delta */}
          {currentStep === 2 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="rounded-xl border border-[#BFDBFE]/60 bg-[#EBF2FE]/50 p-3 text-xs text-[#1E40AF]">
                <p className="font-semibold flex items-center gap-1.5">
                  <FontAwesomeIcon icon={faInfoCircle} />
                  Quota Increments (Entitlement Deltas)
                </p>
                <p className="mt-1 text-xs text-[#1E40AF]/90">
                  Specify the quota values granted by this add-on pack. Leave fields blank or 0 if unaffected.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + Additional Team Members
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.maxTeamMembers ?? ''}
                    onChange={(e) => handleEntitlementChange('maxTeamMembers', e.target.value)}
                    placeholder="e.g. 5"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + Additional Contacts
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.maxContacts ?? ''}
                    onChange={(e) => handleEntitlementChange('maxContacts', e.target.value)}
                    placeholder="e.g. 5000"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + Monthly Broadcasts
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.maxBroadcastsPerMonth ?? ''}
                    onChange={(e) => handleEntitlementChange('maxBroadcastsPerMonth', e.target.value)}
                    placeholder="e.g. 10000"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + Automations & Flows
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.maxAutomations ?? ''}
                    onChange={(e) => handleEntitlementChange('maxAutomations', e.target.value)}
                    placeholder="e.g. 10"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + Additional Storage (MB)
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.maxStorageMb ?? ''}
                    onChange={(e) => handleEntitlementChange('maxStorageMb', e.target.value)}
                    placeholder="e.g. 2048"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + AI Prompt Credits
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.aiCredits ?? ''}
                    onChange={(e) => handleEntitlementChange('aiCredits', e.target.value)}
                    placeholder="e.g. 500"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1.5">
                    + WhatsApp Calling Minutes
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={isLocked}
                    value={formData.entitlements.callingMinutes ?? ''}
                    onChange={(e) => handleEntitlementChange('callingMinutes', e.target.value)}
                    placeholder="e.g. 100"
                    className="w-full rounded-xl border border-gray-200 bg-slate-50/50 px-3.5 py-2 text-xs font-medium text-gray-900 disabled:bg-gray-100 disabled:text-gray-500"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Allowed Base Plans */}
          {currentStep === 3 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                    Allowed Subscription Plans ({formData.planIds.length}/{availablePlans.length})
                  </h4>
                  <p className="text-xs text-gray-500">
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
                  <span className="text-gray-300">|</span>
                  <button
                    type="button"
                    onClick={handleClearAllPlans}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-700 hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {availablePlans.length === 0 ? (
                <p className="text-xs text-gray-400 italic text-center py-6">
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
                            : 'border-gray-200 hover:border-gray-300 bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleTogglePlan(plan.id)}
                          className="mt-0.5 h-4 w-4 rounded-sm border-gray-300 text-[#125FE2] focus:ring-[#125FE2]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-gray-900 truncate">
                              {plan.name}
                            </span>
                            <span className="text-[11px] font-semibold text-gray-500 shrink-0">
                              {formatRupees(plan.monthlyPrice)}/mo
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 uppercase tracking-wide">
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
        <div className="flex items-center justify-between border-t border-gray-200 bg-white px-6 py-4">
          <button
            type="button"
            onClick={currentStep === 1 ? onClose : handleBack}
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 focus:outline-hidden"
          >
            {currentStep > 1 && <FontAwesomeIcon icon={faArrowLeft} />}
            <span>{currentStep === 1 ? 'Cancel' : 'Previous Step'}</span>
          </button>

          <div className="flex items-center gap-2">
            {currentStep < 3 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2 rounded-xl bg-[#125FE2] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E40AF] focus:outline-hidden"
              >
                <span>Continue</span>
                <FontAwesomeIcon icon={faArrowRight} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#125FE2] px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#1E40AF] focus:outline-hidden disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <FontAwesomeIcon icon={faSpinner} spin />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <FontAwesomeIcon icon={faCheck} />
                    <span>{isUpdate ? 'Update Add-On' : 'Create Add-On'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
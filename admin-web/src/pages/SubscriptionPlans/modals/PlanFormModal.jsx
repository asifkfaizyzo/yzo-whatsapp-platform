// admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faCheck,
  faExclamationCircle,
  faLock,
  faPercent,
  faLayerGroup,
  faSliders,
  faTag,
  faEye,
  faCoins,
  faArrowRight,
  faArrowLeft,
} from '@fortawesome/free-solid-svg-icons';
import { planSchema } from '../../../validations/superAdmin.validation';
import {
  DEFAULT_PLAN_FORM_VALUES,
  PLAN_TYPES,
  PLAN_VISIBILITIES,
  paiseToRupees,
  isoToIstInput,
  nowIstInput,
} from '../plans.constants';
import { EntitlementEditor } from './EntitlementEditor';
import StyledSelect from '../../../components/common/StyledSelect';
import StyledDateFilter from '../../../components/common/StyledDateFilter';

// StyledSelect renders its `icon` prop as <Icon size={15} className="..." />.
// These adapters let it render FontAwesome icons seamlessly.
const makeSelectIcon = (icon) => {
  const SelectIcon = ({ size = 15, className = '' }) => (
    <FontAwesomeIcon icon={icon} className={className} style={{ fontSize: size }} />
  );
  return SelectIcon;
};

const PlanTypeSelectIcon = makeSelectIcon(faLayerGroup);
const VisibilitySelectIcon = makeSelectIcon(faEye);

const BASIC_TAB_FIELDS = new Set([
  'name',
  'description',
  'planType',
  'isPromo',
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
    icon: faCoins,
  },
  {
    id: 'ENTITLEMENTS',
    step: '02',
    label: 'Entitlement Quotas & Features',
    icon: faSliders,
  },
];

export const PlanFormModal = ({
  isOpen,
  onClose,
  onSave,
  editingPlan,
  registry,
  loading,
  availableAddOns = [],
}) => {
  const [formData, setFormData] = useState(DEFAULT_PLAN_FORM_VALUES);
  const [errors, setErrors] = useState({});
  const [bannerError, setBannerError] = useState('');
  const [activeTab, setActiveTab] = useState('BASIC');
  const [offerExpiredNote, setOfferExpiredNote] = useState(false);
  const scrollBodyRef = useRef(null);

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

  // CUSTOM plans can only ever be HIDDEN (they are never bought by link)
  const visibilityOptions = useMemo(() => {
    if (formData.planType === 'CUSTOM') {
      return [
        {
          value: 'HIDDEN',
          label: 'Hidden (Assigned by admin only)',
          meta: 'HIDDEN',
        },
      ];
    }
    return Object.entries(PLAN_VISIBILITIES).map(([key, item]) => ({
      value: key,
      label: item.label,
      meta: item.description,
    }));
  }, [formData.planType]);

  useEffect(() => {
    if (editingPlan) {
      // A past offer date cannot be saved, so an expired offer loads as empty
      const offerExpired =
        Boolean(editingPlan.offerValidUntil) &&
        (Boolean(editingPlan.isOfferExpired) ||
          new Date(editingPlan.offerValidUntil).getTime() <= Date.now());

      setFormData({
        name: editingPlan.name || '',
        description: editingPlan.description || '',
        planType: editingPlan.planType || 'REGULAR',
        isPromo:
          editingPlan.planType === 'CUSTOM'
            ? false
            : Boolean(editingPlan.isPromo),
        visibility:
          editingPlan.planType === 'CUSTOM'
            ? 'HIDDEN'
            : editingPlan.visibility || 'PUBLIC',
        sortOrder: editingPlan.sortOrder ?? 0,
        badgeText: editingPlan.badgeText || '',
        monthlyPrice: paiseToRupees(editingPlan.monthlyPrice) ?? 0,
        quarterlyPrice: paiseToRupees(editingPlan.quarterlyPrice),
        annualPrice: paiseToRupees(editingPlan.annualPrice),
        originalPrice: paiseToRupees(editingPlan.originalPrice),
        offerValidUntil: offerExpired
          ? null
          : isoToIstInput(editingPlan.offerValidUntil) || null,
        hasTrial:
          editingPlan.planType === 'CUSTOM'
            ? false
            : editingPlan.hasTrial ?? false,
        trialDays: editingPlan.trialDays ?? 14,
        entitlements: editingPlan.entitlements
          ? { ...editingPlan.entitlements }
          : {},
        allowedAddOnIds: Array.isArray(editingPlan.allowedAddOns)
          ? editingPlan.allowedAddOns.map((a) => (typeof a === 'string' ? a : a.id || a.addOnId))
          : Array.isArray(editingPlan.allowedAddOnIds)
          ? [...editingPlan.allowedAddOnIds]
          : [],
      });
      setOfferExpiredNote(offerExpired);
    } else {
      setFormData(DEFAULT_PLAN_FORM_VALUES);
      setOfferExpiredNote(false);
    }
    setErrors({});
    setBannerError('');
    setActiveTab('BASIC');
  }, [editingPlan, isOpen]);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeTab]);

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
          next.visibility = 'HIDDEN';
          next.hasTrial = false;
          next.isPromo = false;
        } else if (prev.planType === 'CUSTOM') {
          next.visibility = 'PUBLIC';
        }
      }
      return next;
    });

    if (field === 'offerValidUntil') {
      setOfferExpiredNote(false);
    }
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: null }));
    }
    if (bannerError) {
      setBannerError('');
    }
  };

  const handleNextStep = () => {
    const stepErrors = {};
    if (!formData.name || !formData.name.trim()) {
      stepErrors.name = 'Plan name is required';
    }
    if (
      formData.planType !== 'CUSTOM' &&
      (formData.monthlyPrice === null ||
        formData.monthlyPrice === undefined ||
        Number(formData.monthlyPrice) < 1)
    ) {
      stepErrors.monthlyPrice = 'Regular plans require a monthly price of at least ₹1';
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

  const basicStepComplete = Boolean(formData.name?.trim());
  const offerMin = nowIstInput();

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
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 flex items-center justify-center text-[#125FE2] shrink-0">
              <FontAwesomeIcon icon={faLayerGroup} className="text-base" />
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
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20 tnum">
                  Step {activeTab === 'BASIC' ? '1 of 2' : '2 of 2'}
                </span>
                {editLocked && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-md">
                    <FontAwesomeIcon icon={faLock} className="text-[10px]" /> Edit Locked
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                Configure plan metadata, billing cycles, and dynamic entitlement quotas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
          >
            <FontAwesomeIcon icon={faTimes} className="text-sm" />
          </button>
        </div>

        {/* Recessed Pill Dock Step Switcher */}
        <div className="px-6 py-2 bg-white border-b border-slate-200/80 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F4F7FB] border border-slate-200/80 rounded-xl relative">
            {MODAL_TABS.map((tab) => {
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
                  className={`relative z-10 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                    isActive ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="planFormModalActiveTab"
                      className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-sm"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    />
                  )}
                  <span
                    className={`relative z-10 inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px] font-bold ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isCompleted
                        ? 'bg-emerald-500/15 text-emerald-700'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {isCompleted ? (
                      <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
                    ) : (
                      tab.step
                    )}
                  </span>
                  <FontAwesomeIcon icon={tab.icon} className="relative z-10 text-[13px] shrink-0" />
                  <span className="relative z-10 truncate">{tab.label}</span>
                  {tab.id === 'ENTITLEMENTS' && editLocked && (
                    <FontAwesomeIcon
                      icon={faLock}
                      className={`relative z-10 text-[11px] shrink-0 ${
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
        <AnimatePresence>
          {bannerError && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="px-6 pt-3 bg-[#F8FAFC] shrink-0 overflow-hidden"
            >
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                <FontAwesomeIcon icon={faExclamationCircle} className="text-sm text-rose-600 shrink-0" />
                <span className="flex-1">{bannerError}</span>
                <button
                  type="button"
                  onClick={() => setBannerError('')}
                  className="text-rose-500 hover:text-rose-700 p-0.5 rounded transition-colors"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-xs" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 min-h-0 flex flex-col"
        >
          <div
            ref={scrollBodyRef}
            className={`flex-1 min-h-0 px-6 py-4 bg-[#F8FAFC] ${
              activeTab === 'BASIC'
                ? 'overflow-y-scroll [scrollbar-gutter:stable]'
                : 'overflow-hidden flex flex-col'
            }`}
          >
            {activeTab === 'BASIC' ? (
              <div className="space-y-4">
                {/* Active Subscriber Edit-Lock Notice */}
                {editLocked && (
                  <div className="bg-amber-50/90 border border-amber-200/90 rounded-2xl p-4 flex items-start gap-3.5 text-xs text-amber-900 shadow-[0_1px_3px_rgba(15,23,42,0.03)]">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                      <FontAwesomeIcon icon={faLock} className="text-sm" />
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
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                    <FontAwesomeIcon icon={faLayerGroup} className="text-xs text-[#125FE2]" />
                    <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                      Plan Classification & Identity
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <StyledSelect
                      label={
                        isEditing ? 'Plan Type (Immutable)' : 'Plan Type'
                      }
                      required
                      disabled={isEditing}
                      icon={PlanTypeSelectIcon}
                      value={formData.planType}
                      onChange={(val) => handleInputChange('planType', val)}
                      options={planTypeOptions}
                      highlightActive={false}
                    />

                    <StyledSelect
                      label="Visibility Mode"
                      required
                      disabled={formData.planType === 'CUSTOM'}
                      icon={VisibilitySelectIcon}
                      value={formData.visibility}
                      onChange={(val) => handleInputChange('visibility', val)}
                      options={visibilityOptions}
                      highlightActive={false}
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
                        <FontAwesomeIcon
                          icon={faTag}
                          className="text-xs text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="text"
                          maxLength={28}
                          placeholder="e.g. Most Popular"
                          value={formData.badgeText || ''}
                          onChange={(e) =>
                            handleInputChange('badgeText', e.target.value)
                          }
                          className="w-full pl-9 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
                        />
                      </div>
                      {errors.badgeText && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.badgeText}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Plan Name & Sort Order */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                    <div className="sm:col-span-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Plan Name <span className="text-rose-500">*</span>
                        </label>
                        <span className="text-[10px] font-semibold text-slate-400 tnum">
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
                        className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all tnum font-mono"
                      />
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Plan Description
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400 tnum">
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
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <FontAwesomeIcon icon={faCoins} className="text-xs text-[#125FE2]" />
                      <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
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
                            <FontAwesomeIcon icon={faLock} className="text-[10px]" /> Locked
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
                          className={`w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 transition-all disabled:bg-slate-100 disabled:text-slate-400 tnum font-mono ${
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
                            <FontAwesomeIcon icon={faLock} className="text-[10px]" /> Locked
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
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tnum font-mono"
                        />
                      </div>
                      {errors.quarterlyPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.quarterlyPrice}
                        </p>
                      )}
                      {quarterlyDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <FontAwesomeIcon icon={faPercent} className="text-[10px] text-emerald-600 shrink-0" />
                          <span
                            className={
                              quarterlyDiscount > 0
                                ? 'text-emerald-700 font-bold tnum'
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
                            <FontAwesomeIcon icon={faLock} className="text-[10px]" /> Locked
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
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tnum font-mono"
                        />
                      </div>
                      {errors.annualPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.annualPrice}
                        </p>
                      )}
                      {annualDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <FontAwesomeIcon icon={faPercent} className="text-[10px] text-emerald-600 shrink-0" />
                          <span
                            className={
                              annualDiscount > 0
                                ? 'text-emerald-700 font-bold tnum'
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

                  {/* Strikethrough Price & Offer Expiry */}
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
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all tnum font-mono"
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
                          Optional · IST (Indian time)
                        </span>
                      </div>
                      <StyledDateFilter
                        enableTime={true}
                        date={formData.offerValidUntil || ''}
                        setDate={(val) =>
                          handleInputChange('offerValidUntil', val || null)
                        }
                        minDate={offerMin}
                        placeholder="Select offer expiry date & time"
                        hasError={Boolean(errors.offerValidUntil)}
                        triggerClassName="!bg-[#F8FAFC] !border-slate-200/90 !rounded-xl !h-[35px] text-xs font-semibold"
                      />
                      {offerExpiredNote && !errors.offerValidUntil && (
                        <p className="text-[11px] font-semibold text-amber-700 mt-1">
                          The previous offer date has passed and was cleared. Pick a new date or leave it empty.
                        </p>
                      )}
                      {errors.offerValidUntil && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.offerValidUntil}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card 3: Free Trial Settings (REGULAR plans only) */}
                {formData.planType !== 'CUSTOM' && (
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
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
                            formData.hasTrial ? 'translate-x-4' : 'translate-x-0'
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
                          className="w-20 px-2.5 py-1.5 text-xs font-bold bg-[#F8FAFC] border border-[#125FE2]/40 rounded-lg text-center text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#125FE2]/15 tnum font-mono"
                        />
                        <span className="text-xs font-semibold text-slate-500">
                          Days
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Card 4: Promotional Plan Flag (REGULAR plans only) */}
                {formData.planType !== 'CUSTOM' && (
                  <div
                    className={`rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.03)] p-4 sm:p-5 flex items-center gap-3 transition-colors ${
                      formData.isPromo
                        ? 'bg-fuchsia-50/60 border-fuchsia-200/90'
                        : 'bg-white border-slate-200/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        handleInputChange('isPromo', !formData.isPromo)
                      }
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none cursor-pointer ${
                        formData.isPromo ? 'bg-fuchsia-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-xs ring-0 transition duration-200 ease-in-out ${
                          formData.isPromo ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Mark as Promotional Plan
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Tags this plan as a limited-time promotion. Pricing and checkout work exactly like any other regular plan
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <EntitlementEditor
                entitlements={formData.entitlements}
                onChange={(updated) =>
                  handleInputChange('entitlements', updated)
                }
                allowedAddOnIds={formData.allowedAddOnIds || []}
                onAllowedAddOnsChange={(ids) =>
                  handleInputChange('allowedAddOnIds', ids)
                }
                availableAddOns={availableAddOns}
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
                <span className="tnum">
                  Step 2 of 2 — Entitlement Engine (
                  <span className="font-mono font-semibold text-slate-700">
                    {Object.keys(formData.entitlements || {}).length}
                  </span>{' '}
                  custom overrides set)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'ENTITLEMENTS' ? (
                <button
                  type="button"
                  onClick={() => {
                    setBannerError('');
                    setActiveTab('BASIC');
                  }}
                  disabled={loading}
                  className="btn-secondary h-9 px-4 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <FontAwesomeIcon icon={faArrowLeft} className="text-xs" />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="btn-secondary h-9 px-4 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
              )}

              {activeTab === 'BASIC' ? (
                <button
                  key="next-step"
                  type="button"
                  onClick={handleNextStep}
                  className="btn-primary h-9 px-5 rounded-xl bg-[#125FE2] hover:bg-[#0f4fc0] text-white text-xs font-bold shadow-sm transition-all inline-flex items-center gap-2"
                >
                  <span>Configure Entitlements</span>
                  <FontAwesomeIcon icon={faArrowRight} className="text-xs" />
                </button>
              ) : (
                <button
                  key="submit-plan"
                  type="submit"
                  disabled={loading}
                  className="btn-primary h-9 px-5 rounded-xl bg-[#125FE2] hover:bg-[#0f4fc0] text-white text-xs font-bold shadow-sm transition-all disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {loading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Saving Plan...</span>
                    </>
                  ) : (
                    <>
                      <FontAwesomeIcon icon={faCheck} className="text-xs" />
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
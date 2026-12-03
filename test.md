P3 is below: three full replacement files, since each changes well over 60% of its content. You asked for the icon change in `EntitlementEditor.jsx` too, so that file is included, which overrides my earlier "don't touch" note on it.

**Decisions I made, tell me if you want any reversed**
1. **Expired offer dates:** you hadn't answered this, so I used my recommendation. If a plan's offer date has already passed, the form shows the date field empty, so any edit can be saved and the expired offer is cleared. A small amber note under the field says so. Without this, even renaming a badge fails, because both the validator and the backend reject a past date.
2. **Visibility dropdown for CUSTOM:** it is disabled and shows one option, "Hidden (Assigned by admin only)". The normal label, "Only accessible via direct link", would be wrong for CUSTOM plans because they can't be bought by link.
3. **IST label:** the Offer Valid Until hint now reads "Optional · IST (Indian time)", matching your IST rule.
4. **Sub-rupee prices:** the validator now rejects a price between ₹0 and ₹1, such as ₹0.50, because the backend rejects non-zero prices under 100 paise. CUSTOM plans can still be ₹0.
5. **Trial days:** the validator falls back to 14 when trial is off and the value is out of range, so a stray 0 can't be rejected by the backend.

---

### File 1: `PlanFormModal.jsx` (complete replacement)

```jsx
// admin-web/src/pages/SubscriptionPlans/modals/PlanFormModal.jsx (do not remove this comment)
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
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
  faCalendarDays,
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


// StyledSelect renders its `icon` prop as <Icon size={15} className="..." />.
// These adapters let it render FontAwesome icons without touching StyledSelect.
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


  // CUSTOM plans can only ever be HIDDEN (they are never bought by link),
  // so the dropdown shows a single, accurate option for them.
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
      // A past offer date can never be saved (validator and backend both reject it),
      // so an expired offer loads as empty and is cleared on save.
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
        // Convert integer Paise from backend to Rupees for form inputs
        monthlyPrice: paiseToRupees(editingPlan.monthlyPrice) ?? 0,
        quarterlyPrice: paiseToRupees(editingPlan.quarterlyPrice),
        annualPrice: paiseToRupees(editingPlan.annualPrice),
        originalPrice: paiseToRupees(editingPlan.originalPrice),
        // Offer dates are always edited in Indian time (IST)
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


  const basicStepComplete = Boolean(formData.name?.trim());

  // Offer date picker minimum, always in Indian time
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
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 flex items-center justify-center text-[#125FE2] shrink-0">
              <FontAwesomeIcon icon={faLayerGroup} className="text-[20px]" />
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
                    <FontAwesomeIcon icon={faLock} className="text-[12px]" /> Edit Locked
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
            <FontAwesomeIcon icon={faTimes} className="text-[20px]" />
          </button>
        </div>


        {/* Recessed Step Switcher Bar */}
        <div className="px-6 py-2.5 bg-[#F8FAFC] border-b border-slate-200/80 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-xl border border-slate-200/80">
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
                      <FontAwesomeIcon icon={faCheck} className="text-[12px]" />
                    ) : (
                      tab.step
                    )}
                  </span>
                  <FontAwesomeIcon icon={tab.icon} className="text-[14px] shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.id === 'ENTITLEMENTS' && editLocked && (
                    <FontAwesomeIcon
                      icon={faLock}
                      className={`text-[12px] shrink-0 ${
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
              <FontAwesomeIcon icon={faExclamationCircle} className="text-[16px] text-rose-600 shrink-0" />
              <span className="flex-1">{bannerError}</span>
            </div>
          </div>
        )}


        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex-1 min-h-0 flex flex-col"
        >
          <div
            ref={scrollBodyRef}
            className={`flex-1 min-h-0 px-6 py-3 bg-[#F8FAFC] ${
              activeTab === 'BASIC'
                ? 'overflow-y-scroll [scrollbar-gutter:stable]'
                : 'overflow-hidden flex flex-col'
            }`}
          >
            {activeTab === 'BASIC' ? (
              <div className="space-y-4">
                {/* Active Subscriber Edit-Lock Notice */}
                {editLocked && (
                  <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-amber-900">
                    <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                      <FontAwesomeIcon icon={faLock} className="text-[14px]" />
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
                      icon={PlanTypeSelectIcon}
                      value={formData.planType}
                      onChange={(val) => handleInputChange('planType', val)}
                      options={planTypeOptions}
                    />


                    <StyledSelect
                      label="Visibility Mode"
                      required
                      disabled={formData.planType === 'CUSTOM'}
                      icon={VisibilitySelectIcon}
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
                        <FontAwesomeIcon
                          icon={faTag}
                          className="text-[14px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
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
                      <FontAwesomeIcon icon={faCoins} className="text-[16px] text-[#125FE2]" />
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
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tabular-nums"
                        />
                      </div>
                      {errors.quarterlyPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.quarterlyPrice}
                        </p>
                      )}
                      {quarterlyDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <FontAwesomeIcon icon={faPercent} className="text-[12px] text-emerald-600 shrink-0" />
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
                          className="w-full pl-8 pr-3.5 py-2 bg-[#F8FAFC] border border-slate-200/90 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:bg-white focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all disabled:bg-slate-100 disabled:text-slate-400 tabular-nums"
                        />
                      </div>
                      {errors.annualPrice && (
                        <p className="text-[11px] font-semibold text-rose-600 mt-1">
                          {errors.annualPrice}
                        </p>
                      )}
                      {annualDiscount !== null && (
                        <div className="mt-1 flex items-center gap-1 text-[11px]">
                          <FontAwesomeIcon icon={faPercent} className="text-[12px] text-emerald-600 shrink-0" />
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
                          Optional · IST (Indian time)
                        </span>
                      </div>
                      <div className="relative">
                        <FontAwesomeIcon
                          icon={faCalendarDays}
                          className="text-[14px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                        <input
                          type="datetime-local"
                          min={offerMin}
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


                {/* Card 4: Promotional Plan flag (REGULAR plans only) */}
                {formData.planType !== 'CUSTOM' && (
                  <div
                    className={`rounded-xl border shadow-[0_1px_3px_rgba(15,23,42,0.03)] px-4 py-3.5 flex items-center gap-3 transition-colors ${
                      formData.isPromo
                        ? 'bg-fuchsia-50/60 border-fuchsia-200/90'
                        : 'bg-white border-slate-200/85'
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
                  Step 2 of 2 — Entitlement Engine (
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
                  <FontAwesomeIcon icon={faArrowLeft} className="text-[14px]" />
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
                  <FontAwesomeIcon icon={faArrowRight} className="text-[14px]" />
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
                      <FontAwesomeIcon icon={faCheck} className="text-[14px]" />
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

---

### File 2: `superAdmin.validation.js` (complete replacement)

```js
// admin-web/src/validations/superAdmin.validation.js (do not remove this comment)
import { istInputToIso } from "../pages/SubscriptionPlans/plans.constants";


class ValidationError extends Error {
  constructor(inner) {
    super("Validation Error");
    this.name = "ValidationError";
    this.inner = inner; // Array of { path, message }
  }
}
/**
 * Native V2 Subscription Plan Form Validator
 * Matches backend Zod schema constraints (sradmin.plans.schema.js + sradmin.plans.service.js rules)
 * Converts input prices (Rupees) to integer Paise for backend persistence.
 * Only sends keys the strict backend schemas accept.
 * @param {Object} data Raw form input data
 * @param {Object} [options]
 * @param {boolean} [options.isUpdate=false] When true, omits the immutable planType (strict update schema rejects it)
 */
const validatePlan = (data, options = {}) => {
  const errors = [];
  const sanitized = {};
  const isUpdate = Boolean(options.isUpdate || data._isUpdate);


  // 1. Plan Name
  const name = typeof data.name === "string" ? data.name.trim() : "";
  if (!name) {
    errors.push({ path: "name", message: "Plan name is required" });
  } else if (name.length < 2) {
    errors.push({ path: "name", message: "Plan name must be at least 2 characters" });
  } else if (name.length > 60) {
    errors.push({ path: "name", message: "Plan name must not exceed 60 characters" });
  }
  sanitized.name = name;


  // 2. Plan Type (Creation only - immutable on backend)
  const validPlanTypes = ["REGULAR", "CUSTOM"];
  const planType = validPlanTypes.includes(data.planType) ? data.planType : "REGULAR";
  const isCustom = planType === "CUSTOM";
  if (!isUpdate) {
    sanitized.planType = planType;
  }


  // 3. Visibility Mode (CUSTOM plans are always HIDDEN)
  const validVisibilities = ["PUBLIC", "HIDDEN"];
  let visibility = validVisibilities.includes(data.visibility) ? data.visibility : "PUBLIC";
  if (isCustom) {
    visibility = "HIDDEN";
  }
  sanitized.visibility = visibility;


  // 4. Promotional flag (REGULAR only)
  sanitized.isPromo = isCustom ? false : Boolean(data.isPromo);


  // 5. Sort Order
  const sortOrder = Number.isInteger(Number(data.sortOrder)) ? Number(data.sortOrder) : 0;
  if (sortOrder < 0 || sortOrder > 100000) {
    errors.push({ path: "sortOrder", message: "Sort order must be between 0 and 100,000" });
  }
  sanitized.sortOrder = sortOrder;


  // 6. Badge Text
  const badgeText = typeof data.badgeText === "string" ? data.badgeText.trim() : "";
  if (badgeText.length > 40) {
    errors.push({ path: "badgeText", message: "Badge text cannot exceed 40 characters" });
  }
  sanitized.badgeText = badgeText || null;


  // 7. Monthly Price (Input is in Rupees, persist in integer Paise)
  //    REGULAR: at least ₹1. CUSTOM: ₹0 (free) or at least ₹1. Backend rejects non-zero prices under 100 paise.
  const monthlyPriceRupees = Number(data.monthlyPrice);
  if (isNaN(monthlyPriceRupees) || monthlyPriceRupees < 0) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be 0 or greater" });
  } else if (!isCustom && monthlyPriceRupees < 1) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be at least ₹1 for Regular plans" });
  } else if (isCustom && monthlyPriceRupees > 0 && monthlyPriceRupees < 1) {
    errors.push({ path: "monthlyPrice", message: "Monthly price must be ₹0 (free) or at least ₹1" });
  } else if (monthlyPriceRupees > 10000000) {
    errors.push({ path: "monthlyPrice", message: "Monthly price exceeds maximum allowed (₹10,000,000)" });
  }
  sanitized.monthlyPrice = isNaN(monthlyPriceRupees) ? 0 : Math.round(monthlyPriceRupees * 100);


  // 8. Quarterly Price (Input in Rupees, stored in Paise)
  if (data.quarterlyPrice !== null && data.quarterlyPrice !== undefined && data.quarterlyPrice !== "") {
    const qPriceRupees = Number(data.quarterlyPrice);
    if (isNaN(qPriceRupees) || qPriceRupees < 1) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price must be at least ₹1 when set" });
    } else if (qPriceRupees > 10000000) {
      errors.push({ path: "quarterlyPrice", message: "Quarterly price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.quarterlyPrice = isNaN(qPriceRupees) ? null : Math.round(qPriceRupees * 100);
  } else {
    sanitized.quarterlyPrice = null;
  }


  // 9. Annual Price (Input in Rupees, stored in Paise)
  if (data.annualPrice !== null && data.annualPrice !== undefined && data.annualPrice !== "") {
    const aPriceRupees = Number(data.annualPrice);
    if (isNaN(aPriceRupees) || aPriceRupees < 1) {
      errors.push({ path: "annualPrice", message: "Annual price must be at least ₹1 when set" });
    } else if (aPriceRupees > 10000000) {
      errors.push({ path: "annualPrice", message: "Annual price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.annualPrice = isNaN(aPriceRupees) ? null : Math.round(aPriceRupees * 100);
  } else {
    sanitized.annualPrice = null;
  }


  // 10. Original Price (Input in Rupees, stored in Paise)
  if (data.originalPrice !== null && data.originalPrice !== undefined && data.originalPrice !== "") {
    const oPriceRupees = Number(data.originalPrice);
    if (isNaN(oPriceRupees) || oPriceRupees < 1) {
      errors.push({ path: "originalPrice", message: "Original price must be at least ₹1 when set" });
    } else if (oPriceRupees <= monthlyPriceRupees) {
      errors.push({ path: "originalPrice", message: "Original price must be greater than monthly price" });
    } else if (oPriceRupees > 10000000) {
      errors.push({ path: "originalPrice", message: "Original price exceeds maximum allowed (₹10,000,000)" });
    }
    sanitized.originalPrice = isNaN(oPriceRupees) ? null : Math.round(oPriceRupees * 100);
  } else {
    sanitized.originalPrice = null;
  }


  // 11. Offer Valid Until
  //     The form value is an Indian-time (IST) "datetime-local" string, converted to a UTC ISO string.
  //     Must be in the future (backend rejects past dates).
  if (data.offerValidUntil) {
    const iso = istInputToIso(data.offerValidUntil);
    const ts = iso ? new Date(iso).getTime() : NaN;
    if (Number.isNaN(ts)) {
      errors.push({ path: "offerValidUntil", message: "Invalid offer validity date" });
      sanitized.offerValidUntil = null;
    } else if (ts <= Date.now()) {
      errors.push({ path: "offerValidUntil", message: "Offer validity date must be in the future (Indian time)" });
      sanitized.offerValidUntil = null;
    } else {
      sanitized.offerValidUntil = iso;
    }
  } else {
    sanitized.offerValidUntil = null;
  }


  // 12. Free Trial & Trial Days (CUSTOM plans can never have a trial)
  const hasTrial = isCustom ? false : Boolean(data.hasTrial);
  sanitized.hasTrial = hasTrial;


  let trialDays = Number.isInteger(Number(data.trialDays)) ? Number(data.trialDays) : 14;
  if (trialDays < 1 || trialDays > 365) {
    if (hasTrial) {
      errors.push({ path: "trialDays", message: "Trial days must be between 1 and 365" });
    } else {
      trialDays = 14;
    }
  }
  sanitized.trialDays = trialDays;


  // 13. Description
  const description = typeof data.description === "string" ? data.description.trim() : "";
  if (description.length > 2000) {
    errors.push({ path: "description", message: "Description cannot exceed 2000 characters" });
  }
  sanitized.description = description || null;


  // 14. Entitlements Payload
  sanitized.entitlements = data.entitlements && typeof data.entitlements === "object" ? data.entitlements : {};


  if (errors.length > 0) {
    throw new ValidationError(errors);
  }


  return sanitized;
};



export const planSchema = {
  validate: async (data, options = {}) => validatePlan(data, options),
};


export const loginSchema = {
  validate: async (data) => {
    const errors = [];
    const email = typeof data.email === "string" ? data.email.trim() : "";
    const password = typeof data.password === "string" ? data.password : "";
    if (!email) errors.push({ path: "email", message: "Email is required" });
    if (!password) errors.push({ path: "password", message: "Password is required" });
    if (errors.length > 0) throw new ValidationError(errors);
    return { email, password };
  },
};


export const tenantSchema = {
  validate: async (data) => {
    const errors = [];
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const email = typeof data.email === "string" ? data.email.trim() : "";
    if (!name) errors.push({ path: "name", message: "Company name is required" });
    if (!email) errors.push({ path: "email", message: "Email is required" });
    if (errors.length > 0) throw new ValidationError(errors);
    return { name, email, phone: data.phone || null };
  },
};
```

---

### File 3: `EntitlementEditor.jsx` (complete replacement, lucide to FontAwesome only)

Logic and layout are untouched. Only the icon imports and every icon usage changed.

```jsx
// admin-web/src/pages/SubscriptionPlans/modals/EntitlementEditor.jsx (do not remove this comment)
import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faUsers,
  faUserCheck,
  faBolt,
  faMessage,
  faHardDrive,
  faCode,
  faRobot,
  faPhone,
  faShareNodes,
  faLayerGroup,
  faSliders,
  faCheck,
  faLock,
  faUnlock,
  faInfinity,
  faBan,
  faWandMagicSparkles,
  faSearch,
  faTimes,
  faRotateLeft,
  faFolderOpen,
} from "@fortawesome/free-solid-svg-icons";
import {
  UNLIMITED_VALUE,
  ENTITLEMENT_CATEGORIES,
  INTEGRATION_CATALOG,
  CHANNEL_CATALOG,
} from "../plans.constants";


const CATEGORY_ICONS = {
  TEAM: faUsers,
  AUDIENCE: faUserCheck,
  AUTOMATION: faBolt,
  MESSAGING: faMessage,
  STORAGE: faHardDrive,
  API: faCode,
  AI: faRobot,
  CALLING: faPhone,
  CHANNELS: faShareNodes,
  INTEGRATIONS: faLayerGroup,
  FEATURES: faSliders,
};


const USAGE_META = {
  STATIC: {
    label: "Static DB",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200/80",
    tooltip: "Checked live against database row counts",
  },
  METERED: {
    label: "Metered / Mo",
    badgeClass: "bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/20",
    tooltip: "Resets monthly per billing cycle with Credit Pool rollover",
  },
  CONFIG: {
    label: "Throughput",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200/80",
    tooltip: "Configures worker speed / system parameter",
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
    categoriesList[0] || "TEAM",
  );
  const [searchQuery, setSearchQuery] = useState("");


  const getEntitlementValue = (key, meta) => {
    if (entitlements[key] !== undefined && entitlements[key] !== null) {
      return entitlements[key];
    }
    return (
      meta?.default ??
      (meta?.type === "BOOLEAN"
        ? false
        : meta?.type === "STRING_ARRAY"
          ? []
          : 0)
    );
  };


  const isCapabilityEnabled = (item) => {
    const val = getEntitlementValue(item.key, item);
    if (item.type === "BOOLEAN") return Boolean(val);
    if (item.type === "STRING_ARRAY")
      return Array.isArray(val) && val.length > 0;
    if (item.type === "INT") return val === UNLIMITED_VALUE || Number(val) > 0;
    return false;
  };


  const handleEntitlementChange = (key, value) => {
    if (disabled) return;
    onChange({
      ...entitlements,
      [key]: value,
    });
  };


  const handleResetCategoryDefaults = () => {
    if (disabled) return;
    const updated = { ...entitlements };
    currentCategoryEntitlements.forEach((item) => {
      updated[item.key] =
        item.default ??
        (item.type === "BOOLEAN"
          ? false
          : item.type === "STRING_ARRAY"
            ? []
            : 0);
    });
    onChange(updated);
  };


  const isSearching = searchQuery.trim().length > 0;


  const currentCategoryEntitlements = useMemo(() => {
    if (isSearching) {
      const q = searchQuery.trim().toLowerCase();
      return registryEntitlements.filter(
        (e) =>
          e.label?.toLowerCase().includes(q) ||
          e.key?.toLowerCase().includes(q) ||
          e.description?.toLowerCase().includes(q) ||
          e.category?.toLowerCase().includes(q),
      );
    }
    return registryEntitlements.filter((e) => e.category === activeCategory);
  }, [registryEntitlements, activeCategory, searchQuery, isSearching]);


  const activeCategoryIcon = CATEGORY_ICONS[activeCategory] || faSliders;


  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Edit Locked Notice */}
      {disabled && (
        <div className="bg-amber-50/90 border border-amber-200/90 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-900 shadow-2xs shrink-0">
          <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faLock} className="text-[14px]" />
          </div>
          <div>
            <span className="font-bold">Entitlement Quotas Locked:</span>{" "}
            <span className="text-amber-800">
              Quotas and feature flags cannot be modified while this plan has
              active subscribers or mandates. Duplicate this plan to create a
              new version.
            </span>
          </div>
        </div>
      )}


      {/* Split-Pane Directory + Expanded Capability Inspector */}
      <div className="bg-white border border-slate-200/85 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.03)] overflow-hidden flex flex-col md:flex-row flex-1 min-h-0">
        {/* LEFT PANE: Vertical Category Directory Sidebar */}
        <div className="w-full md:w-56 lg:w-60 bg-[#F8FAFC] border-b md:border-b-0 md:border-r border-slate-200/85 flex flex-col shrink-0 min-h-0 ">
          {/* Quick Search Bar */}
          <div className="p-2.5 border-b border-slate-200/80">
            <div className="relative">
              <FontAwesomeIcon
                icon={faSearch}
                className="text-[14px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter capabilities..."
                className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200/90 rounded-lg text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#125FE2] focus:ring-2 focus:ring-[#125FE2]/15 transition-all"
              />
              {isSearching && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <FontAwesomeIcon icon={faTimes} className="text-[14px]" />
                </button>
              )}
            </div>
          </div>


          {/* Directory Section Label */}
          <div className="px-3 pt-2.5 pb-1 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Capability Folders
            </span>
            <span className="text-[10px] font-bold text-slate-400 tabular-nums">
              {categoriesList.length}
            </span>
          </div>


          {/* Vertical Folder List */}
          <div className="p-2 space-y-0.5 flex-1 min-h-0 overflow-y-auto ">
            {categoriesList.map((catKey) => {
              const catMeta = ENTITLEMENT_CATEGORIES[catKey] || {
                label: catKey,
              };
              const catIcon = CATEGORY_ICONS[catKey] || faSliders;
              const isSelected = !isSearching && activeCategory === catKey;


              const catItems = registryEntitlements.filter(
                (e) => e.category === catKey,
              );
              const enabledCount = catItems.filter(isCapabilityEnabled).length;


              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory(catKey);
                  }}
                  className={`relative w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer group ${
                    isSelected
                      ? "text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                  }`}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="entitlementDirectoryActivePill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
                    />
                  )}


                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? "bg-white/15 text-white"
                          : "bg-white border border-slate-200/80 text-slate-500 group-hover:text-[#125FE2] group-hover:border-[#125FE2]/30"
                      }`}
                    >
                      <FontAwesomeIcon icon={catIcon} className="text-[14px]" />
                    </div>
                    <span className="text-xs font-bold truncate">
                      {catMeta.label}
                    </span>
                  </div>


                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums shrink-0 transition-colors ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : enabledCount > 0
                          ? "bg-[#125FE2]/10 text-[#125FE2]"
                          : "bg-slate-200/70 text-slate-500"
                    }`}
                    title={`${enabledCount} of ${catItems.length} enabled`}
                  >
                    {enabledCount}/{catItems.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>


        {/* RIGHT PANE: Expanded Capability Inspector */}
        <div className="flex-1 min-w-0 flex flex-col bg-white min-h-0">
          {/* Inspector Header Bar */}
          <div className="px-5 py-3 bg-[#F8FAFC]/80 border-b border-slate-200/85 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
                <FontAwesomeIcon
                  icon={isSearching ? faSearch : activeCategoryIcon}
                  className="text-[14px]"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider truncate">
                    {isSearching
                      ? `Search Results for "${searchQuery}"`
                      : `${
                          ENTITLEMENT_CATEGORIES[activeCategory]?.label ||
                          activeCategory
                        } Capabilities`}
                  </h4>
                  <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 text-slate-600 text-[10px] font-bold tabular-nums">
                    {currentCategoryEntitlements.length}{" "}
                    {currentCategoryEntitlements.length === 1
                      ? "rule"
                      : "rules"}
                  </span>
                </div>
              </div>
            </div>


            {!disabled &&
              !isSearching &&
              currentCategoryEntitlements.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCategoryDefaults}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-transparent hover:border-slate-200/80 transition-all cursor-pointer shrink-0"
                  title="Reset this folder to registry defaults"
                >
                  <FontAwesomeIcon icon={faRotateLeft} className="text-[12px]" />
                  <span>Reset Defaults</span>
                </button>
              )}
          </div>


          {/* Expanded Capability List */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/75 pb-6">
            {currentCategoryEntitlements.length === 0 ? (
              <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <FontAwesomeIcon icon={faFolderOpen} className="text-[16px]" />
                </div>
                <p className="text-xs font-bold text-slate-600">
                  No matching capabilities found
                </p>
                <p className="text-[11px] text-slate-400 max-w-xs">
                  {isSearching
                    ? "Try clearing your search filter or searching by another capability keyword."
                    : "No entitlement definitions exist in this folder."}
                </p>
              </div>
            ) : (
              currentCategoryEntitlements.map((item) => {
                const val = getEntitlementValue(item.key, item);
                const isUnlimited =
                  item.type === "INT" && val === UNLIMITED_VALUE;
                const isZeroBlocked = item.type === "INT" && Number(val) === 0;
                const usageInfo = USAGE_META[item.usage];
                const isArrayType = item.type === "STRING_ARRAY";


                return (
                  <div
                    key={item.key}
                    className={`px-5 py-4 transition-colors ${
                      disabled
                        ? "bg-slate-50/40 opacity-85"
                        : "hover:bg-[#F8FAFC]/70"
                    }`}
                  >
                    <div
                      className={`flex flex-col ${
                        isArrayType
                          ? "gap-3"
                          : "lg:flex-row lg:items-center lg:justify-between gap-3.5"
                      }`}
                    >
                      {/* Left Column: Label, Metadata Badges, Description */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {item.label}
                          </span>


                          {isSearching && (
                            <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200/80">
                              {ENTITLEMENT_CATEGORIES[item.category]?.label ||
                                item.category}
                            </span>
                          )}


                          {usageInfo && (
                            <span
                              title={usageInfo.tooltip}
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider ${usageInfo.badgeClass}`}
                            >
                              {usageInfo.label}
                            </span>
                          )}


                          {item.implemented === false && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200/80 px-1.5 py-0.5 rounded uppercase tracking-wider"
                              title="Roadmap placeholder capability (not yet enforced in backend)"
                            >
                              <FontAwesomeIcon icon={faWandMagicSparkles} className="text-[10px]" />
                              Roadmap
                            </span>
                          )}
                        </div>


                        {item.description && (
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {item.description}
                          </p>
                        )}


                        <div className="flex items-center gap-2 pt-0.5 text-[10px] text-slate-400 font-medium">
                          <code className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded">
                            {item.key}
                          </code>
                          {item.default !== undefined && (
                            <span>
                              • Default:{" "}
                              <strong className="text-slate-600">
                                {item.default === UNLIMITED_VALUE
                                  ? "Unlimited"
                                  : Array.isArray(item.default)
                                    ? `${item.default.length} selected`
                                    : String(item.default)}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>


                      {/* Right Column / Bottom Tray: Value Controls */}
                      <div className="shrink-0">
                        {/* 1. INT QUOTA CONTROLS */}
                        {item.type === "INT" && (
                          <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                            {/* Numeric Input or Unlimited Readout */}
                            <div className="relative w-36 sm:w-40">
                              {isUnlimited ? (
                                <div className="w-full h-8 px-3 bg-[#125FE2]/8 border border-[#125FE2]/25 rounded-lg text-xs font-bold text-[#125FE2] flex items-center gap-1.5">
                                  <FontAwesomeIcon icon={faInfinity} className="text-[14px] shrink-0" />
                                  <span>Unlimited</span>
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
                                      if (raw === "-1") {
                                        handleEntitlementChange(
                                          item.key,
                                          UNLIMITED_VALUE,
                                        );
                                        return;
                                      }
                                      const numVal = parseInt(raw, 10);
                                      handleEntitlementChange(
                                        item.key,
                                        isNaN(numVal) ? 0 : Math.max(0, numVal),
                                      );
                                    }}
                                    className={`w-full h-8 pl-3 pr-14 text-xs font-bold bg-white border rounded-lg focus:outline-none focus:ring-2 transition-all tabular-nums ${
                                      isZeroBlocked
                                        ? "border-rose-200 text-rose-600 focus:border-rose-400 focus:ring-rose-500/15"
                                        : "border-slate-200/90 text-slate-900 focus:border-[#125FE2] focus:ring-[#125FE2]/15"
                                    } disabled:bg-slate-100 disabled:text-slate-400`}
                                  />
                                  {isZeroBlocked ? (
                                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-rose-500 pointer-events-none">
                                      Blocked
                                    </span>
                                  ) : (
                                    item.unit && (
                                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none truncate max-w-[52px]">
                                        {item.unit}
                                      </span>
                                    )
                                  )}
                                </div>
                              )}
                            </div>


                            {/* Quick Block (0) Button */}
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(
                                  item.key,
                                  isZeroBlocked
                                    ? item.default > 0
                                      ? item.default
                                      : 1
                                    : 0,
                                )
                              }
                              title="Set quota to 0 (Blocked)"
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                isZeroBlocked
                                  ? "bg-rose-50 text-rose-700 border-rose-200/90 shadow-2xs"
                                  : "bg-white text-slate-500 border-slate-200/90 hover:text-slate-800 hover:border-slate-300"
                              } ${
                                disabled
                                  ? "opacity-50 cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faBan} className="text-[12px]" />
                              <span>Block</span>
                            </button>


                            {/* Unlimited (-1) Pill Button */}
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
                                    : UNLIMITED_VALUE,
                                )
                              }
                              title="Set quota to Unlimited (-1)"
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-all ${
                                isUnlimited
                                  ? "bg-[#125FE2] text-white border-[#125FE2] shadow-2xs"
                                  : "bg-white text-slate-600 border-slate-200/90 hover:text-slate-900 hover:border-slate-300"
                              } ${
                                disabled
                                  ? "opacity-50 cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faInfinity} className="text-[14px]" />
                              <span>Unlimited</span>
                            </button>
                          </div>
                        )}


                        {/* 2. BOOLEAN SEGMENTED SWITCH */}
                        {item.type === "BOOLEAN" && (
                          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F4F7FB] border border-slate-200/85">
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, false)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                                !val
                                  ? "bg-white text-slate-800 shadow-2xs border border-slate-200/60"
                                  : "text-slate-500 hover:text-slate-700"
                              } ${
                                disabled
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faLock} className="text-[12px]" />
                              <span>Locked</span>
                            </button>
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                handleEntitlementChange(item.key, true)
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all ${
                                val
                                  ? "bg-[#125FE2] text-white shadow-2xs"
                                  : "text-slate-500 hover:text-slate-700"
                              } ${
                                disabled
                                  ? "cursor-not-allowed"
                                  : "cursor-pointer"
                              }`}
                            >
                              <FontAwesomeIcon icon={faUnlock} className="text-[12px]" />
                              <span>Unlocked</span>
                            </button>
                          </div>
                        )}


                        {/* 3. STRING_ARRAY CATALOG WHITELIST */}
                        {item.type === "STRING_ARRAY" &&
                          (() => {
                            const catalogOptions =
                              item.catalog ||
                              (item.key === "allowedIntegrations"
                                ? INTEGRATION_CATALOG
                                : CHANNEL_CATALOG);
                            const currentArray = Array.isArray(val) ? val : [];
                            const allSelected =
                              catalogOptions.length > 0 &&
                              catalogOptions.every((opt) =>
                                currentArray.includes(opt),
                              );


                            return (
                              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Allowed Whitelist ({currentArray.length} of{" "}
                                    {catalogOptions.length} active)
                                  </span>
                                  {!disabled && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleEntitlementChange(
                                          item.key,
                                          allSelected
                                            ? []
                                            : [...catalogOptions],
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#125FE2] hover:underline cursor-pointer"
                                    >
                                      {allSelected ? "Clear All" : "Select All"}
                                    </button>
                                  )}
                                </div>


                                <div className="flex flex-wrap gap-1.5">
                                  {catalogOptions.map((option) => {
                                    const isSelected =
                                      currentArray.includes(option);


                                    return (
                                      <button
                                        key={option}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() => {
                                          const nextArray = isSelected
                                            ? currentArray.filter(
                                                (o) => o !== option,
                                              )
                                            : [...currentArray, option];
                                          handleEntitlementChange(
                                            item.key,
                                            nextArray,
                                          );
                                        }}
                                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border inline-flex items-center gap-1.5 transition-all ${
                                          isSelected
                                            ? "bg-[#125FE2] text-white border-[#125FE2] shadow-2xs"
                                            : "bg-white text-slate-600 border-slate-200/90 hover:border-slate-300 hover:text-slate-900"
                                        } ${
                                          disabled
                                            ? "opacity-50 cursor-not-allowed"
                                            : "cursor-pointer"
                                        }`}
                                      >
                                        <div
                                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                                            isSelected
                                              ? "bg-white/20 border-white/40 text-white"
                                              : "bg-slate-100 border-slate-300 text-transparent"
                                          }`}
                                        >
                                          <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
                                        </div>
                                        <span>{option.replace(/_/g, " ")}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};


export default EntitlementEditor;
```

---

### P3 test checklist
1. **Create REGULAR:** a ₹499 plan saves with no 400 error, and the Promo toggle is visible.
2. **Promo:** turn it on, save, and the card shows the fuchsia Promo pill. The "Promotional" filter then returns it.
3. **Create CUSTOM:**
   - Switching Plan Type to Custom hides the trial and promo cards.
   - Visibility locks to "Hidden (Assigned by admin only)".
   - There is no tenant picker.
   - A ₹0 price saves.
   - Switching back to Regular restores Public and the two toggles.
4. **Edit and Clone:**
   - Plan Type is disabled on edit.
   - Cloning a plan with `isPromo` keeps the toggle on.
   - A plan with an expired offer opens with an empty date and the amber note, and a badge rename saves and clears the offer.
5. **Offer date (IST):** set 6:30 PM, save and reopen, and it still shows 6:30 PM (no timezone drift). The card shows "…06:30 PM IST".
6. **Validation:** ₹0.50 on a CUSTOM plan, or a past offer date, shows an inline error.
7. **Icons:** the form, both dropdown icons and every entitlement folder icon render. If Vite says an icon "does not provide an export named …", send me the output of `Get-Content admin-web\package.json | Select-String fortawesome`. The likeliest names are `faSliders`, `faMessage`, `faHardDrive` and `faRotateLeft`.

### Two things I did not change (they need your say-so)
1. **Field length limits:** the inputs are narrower than the backend allows. The form stops name at 50 (backend 60), badge at 28 (backend 40) and description at 200 (backend 2000). Raise them to match, or keep the tighter UI limits?
2. **Save errors:** in `handleSubmit`, a failure that isn't a validation error, such as a backend 409 or 400, is swallowed inside the modal. If `usePlans` already shows a toast for it, nothing is lost. If it doesn't, the admin sees nothing. I'd show the backend message in the red banner, but I'd need `usePlans.js` to confirm it won't double-report. Want that, and can you paste `usePlans.js`?

The still-open P2 questions are the date-only offer banner, the green Public badge in the table row, and adding `hasHistory` and `locks` to the plan list so Delete hides correctly.
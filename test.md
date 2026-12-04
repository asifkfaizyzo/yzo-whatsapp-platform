Phase C complete — lifecycle actions + add-ons stabilized for strict backend schemas.

### What changed

**1. `SubLifecycleActionsPanel.jsx`:**
- Plans dropdown now calls `getPlansCatalog({ status: 'ACTIVE' })` with robust list parsing, no `isActive` 400.
- Billing cycles strictly `MONTHLY | QUARTERLY | ANNUAL` — `YEARLY` / lifetime removed everywhere.
- `ASSIGN`: payload fixed to `{ planId, billingCycle, assignmentMode, noExpiry, payment?, reason? }`. `planSource` → `assignmentMode`, `notes` → `reason`, offline methods use exact backend enums `offline_bank_transfer | cash | direct_upi | cheque | imps | neft | rtgs`, reference 3..64 validated, `noExpiry` omitted for `REQUIRE_ONLINE_PAYMENT` and toggle only for `COMPLIMENTARY`.
- `MIGRATE`: payload fixed to `{ planId, billingCycle, dryRun, expectedAmountPaise?, reason? }`. Removed `tenantId/targetPlanId/targetBillingCycle/notes` 400. Confirm gated until dry-run preview exists.
- `GRACE`: key fixed `graceDays` → `days`.
- `EXTEND`: validates days 1..3650 vs valid date, sends exactly one key.
- Syncs `initialActionKey` prop so Overview `Assign Plan` opens `ASSIGN` workspace.

**2. `SubAddOnsView.jsx` (Option B):**
- Keeps active grants table as-is.
- Grant panel shows graceful empty catalog state: `No add-on catalog items configured yet.` when catalog 404/empty, disables grant submit.
- Fixed catalog `useEffect` loop dep, robust parsing, no `isActive` query to avoid strict validation errors.

---

```jsx
// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubLifecycleActionsPanel.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faCheckCircle,
  faCompass,
  faRightLeft,
  faCalendarPlus,
  faClock,
  faBan,
  faShieldAlt,
  faTrashAlt,
  faCalculator,
  faExclamationTriangle,
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../TenantBadges';
import {
  getPlansCatalog,
  assignSubscriptionPlan,
  migrateSubscriptionPlan,
  extendSubscriptionPeriod,
  extendSubscriptionGrace,
  blockSubscription,
  unblockSubscription,
  clearStagedSubscriptionPlan,
} from '../../../../../../api/subscriptions';

const CARD_SHELL =
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';
const TILE_SHELL =
  'flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70';

const ACTION_TITLES = {
  ASSIGN: {
    title: 'Assign Subscription Plan',
    sub: 'Directly activate a plan using complimentary grant, offline payment, or online checkout link.',
    icon: faCompass,
  },
  MIGRATE: {
    title: 'Migrate Subscription Plan',
    sub: 'Upgrade or downgrade plan tier with proration calculation preview.',
    icon: faRightLeft,
  },
  EXTEND: {
    title: 'Extend Billing Period',
    sub: 'Grant additional days to current period without charging.',
    icon: faCalendarPlus,
  },
  GRACE: {
    title: 'Extend Grace Period Window',
    sub: 'Override policy grace window to lengthen time before data deletion.',
    icon: faClock,
  },
  BLOCK: {
    title: 'Block or Unblock Subscription',
    sub: 'Manage access suspension for this tenant workspace.',
    icon: faBan,
  },
  CLEAR_PENDING: {
    title: 'Discard Staged Plan',
    sub: 'Cancel scheduled migration waiting for the next billing cycle.',
    icon: faTrashAlt,
  },
};

const BILLING_CYCLE_OPTIONS = [
  { value: 'MONTHLY', label: 'Monthly Billing' },
  { value: 'QUARTERLY', label: 'Quarterly Billing' },
  { value: 'ANNUAL', label: 'Annual Billing' },
];

const OFFLINE_PAYMENT_METHODS = [
  { value: 'offline_bank_transfer', label: 'Offline Bank Transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'direct_upi', label: 'Direct UPI' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'imps', label: 'IMPS' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
];

const formatInr = (amountPaise) => {
  if (amountPaise === null || amountPaise === undefined || Number.isNaN(Number(amountPaise))) return '₹0.00';
  return `₹${(Number(amountPaise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const parsePlansList = (res) => {
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.plans)) return res.data.plans;
  if (Array.isArray(res?.data?.items)) return res.data.items;
  if (Array.isArray(res?.plans)) return res.plans;
  return [];
};

const getPreviewExpectedAmount = (preview) => {
  if (!preview) return undefined;
  const candidates = [
    preview.netPayablePaise,
    preview.expectedAmountPaise,
    preview.proration?.netPayablePaise,
    preview.proration?.expectedAmountPaise,
    preview.amountPaise,
  ];
  for (const c of candidates) {
    if (c !== null && c !== undefined && !Number.isNaN(Number(c))) return Math.round(Number(c));
  }
  return undefined;
};

const SubLifecycleActionsPanel = ({
  tenantId,
  tenantName,
  currentSubscription = {},
  effectiveGraceDays = 14,
  initialActionKey = 'ASSIGN',
  onClose,
  onSuccess,
  notify,
}) => {
  const [actionKey, setActionKey] = useState(initialActionKey);
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState(null);

  // ASSIGN form state
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignCycle, setAssignCycle] = useState('MONTHLY');
  const [assignSource, setAssignSource] = useState('COMPLIMENTARY');
  const [assignNoExpiry, setAssignNoExpiry] = useState(false);
  const [assignPaymentMethod, setAssignPaymentMethod] = useState('offline_bank_transfer');
  const [assignPaymentRef, setAssignPaymentRef] = useState('');
  const [assignAmountInr, setAssignAmountInr] = useState('');
  const [assignPaidAt, setAssignPaidAt] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [assignNotes, setAssignNotes] = useState('');

  // MIGRATE form state
  const [migrateTargetPlanId, setMigrateTargetPlanId] = useState('');
  const [migrateTargetCycle, setMigrateTargetCycle] = useState('MONTHLY');
  const [dryRunPreview, setDryRunPreview] = useState(null);
  const [dryRunning, setDryRunning] = useState(false);
  const [migrateNotes, setMigrateNotes] = useState('');

  // EXTEND form state
  const [extendMode, setExtendMode] = useState('DAYS'); // 'DAYS' | 'DATE'
  const [extendDays, setExtendDays] = useState('30');
  const [extendNewPeriodEnd, setExtendNewPeriodEnd] = useState('');
  const [extendReason, setExtendReason] = useState('');

  // GRACE form state
  const [graceDays, setGraceDays] = useState(
    Math.max(Number(effectiveGraceDays || 14) + 7, 21).toString()
  );
  const [graceReason, setGraceReason] = useState('');

  // BLOCK form state
  const isCurrentlyBlocked = Boolean(
    currentSubscription?.block ||
      currentSubscription?.isBlocked ||
      currentSubscription?.blockedAt ||
      currentSubscription?.state === 'BLOCKED' ||
      currentSubscription?.status === 'BLOCKED'
  );
  const [blockReason, setBlockReason] = useState('');

  // Sync when parent jumps directly to an action (e.g. Overview Assign Plan)
  useEffect(() => {
    setActionKey(initialActionKey);
    setActionError(null);
    setDryRunPreview(null);
  }, [initialActionKey]);

  // Load plans catalog for Assign & Migrate forms
  useEffect(() => {
    let mounted = true;
    const fetchCatalog = async () => {
      setLoadingPlans(true);
      try {
        const res = await getPlansCatalog({ status: 'ACTIVE' });
        if (!mounted) return;
        const list = parsePlansList(res);
        setPlans(list);
        if (list.length > 0) {
          setAssignPlanId((prev) => prev || list[0].id);
          setMigrateTargetPlanId((prev) => prev || list[0].id);
        } else {
          setAssignPlanId('');
          setMigrateTargetPlanId('');
        }
      } catch {
        if (mounted) setPlans([]);
      } finally {
        if (mounted) setLoadingPlans(false);
      }
    };
    fetchCatalog();
    return () => {
      mounted = false;
    };
  }, []);

  // 1. Submit Assign Plan
  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    setActionError(null);

    if (!tenantId) {
      setActionError('Missing tenant id.');
      return;
    }
    if (!assignPlanId) {
      setActionError('Please select a target plan.');
      return;
    }

    const assignmentMode = assignSource;
    const reason = assignNotes.trim();

    if (assignmentMode === 'PAID_OFFLINE') {
      const ref = assignPaymentRef.trim();
      if (ref.length < 3 || ref.length > 64) {
        setActionError('Offline payment reference is required (3-64 characters).');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        planId: assignPlanId,
        billingCycle: assignCycle,
        assignmentMode,
      };

      // REQUIRE_ONLINE_PAYMENT must not carry period / grace overrides.
      // COMPLIMENTARY may be non-expiring, PAID_OFFLINE always expires.
      if (assignmentMode !== 'REQUIRE_ONLINE_PAYMENT') {
        payload.noExpiry = assignmentMode === 'COMPLIMENTARY' ? Boolean(assignNoExpiry) : false;
      }

      if (reason) payload.reason = reason;

      if (assignmentMode === 'PAID_OFFLINE') {
        const payment = {
          method: assignPaymentMethod,
          reference: assignPaymentRef.trim(),
        };
        if (assignAmountInr !== '' && assignAmountInr !== null) {
          const parsed = parseFloat(assignAmountInr);
          if (Number.isNaN(parsed) || parsed < 0) {
            setActionError('Amount received must be a valid non-negative number.');
            setSubmitting(false);
            return;
          }
          payment.amountPaise = Math.round(parsed * 100);
        }
        if (assignPaidAt) {
          const d = new Date(assignPaidAt);
          if (Number.isNaN(d.getTime())) {
            setActionError('Payment date is invalid.');
            setSubmitting(false);
            return;
          }
          payment.paidAt = d.toISOString();
        }
        payload.payment = payment;
      }

      const res = await assignSubscriptionPlan(tenantId, payload);
      if (res?.success) {
        onSuccess(res?.message || 'Plan assigned successfully.');
      } else {
        setActionError(res?.message || 'Failed to assign plan.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message || err?.message || 'Failed to assign plan.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // 2. Dry Run Migrate Plan
  const handleMigrateDryRun = async () => {
    setActionError(null);
    if (!migrateTargetPlanId) {
      setActionError('Please select a target plan.');
      return;
    }
    setDryRunning(true);
    setDryRunPreview(null);

    try {
      const payload = {
        planId: migrateTargetPlanId,
        billingCycle: migrateTargetCycle,
        dryRun: true,
      };
      const reason = migrateNotes.trim();
      if (reason) payload.reason = reason;

      const res = await migrateSubscriptionPlan(tenantId, payload);
      if (res?.success && res.data) {
        setDryRunPreview(res.data);
      } else {
        setActionError(res?.message || 'Failed to calculate migration preview.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to calculate migration preview.'
      );
    } finally {
      setDryRunning(false);
    }
  };

  // 3. Confirm Final Migration
  const handleMigrateConfirm = async () => {
    setActionError(null);
    if (!migrateTargetPlanId) {
      setActionError('Please select a target plan.');
      return;
    }
    const expectedAmountPaise = getPreviewExpectedAmount(dryRunPreview);
    if (expectedAmountPaise === undefined) {
      setActionError('Please run Preview Proration (Dry-Run) first to lock the payable amount.');
      return;
    }
    setSubmitting(true);

    try {
      const payload = {
        planId: migrateTargetPlanId,
        billingCycle: migrateTargetCycle,
        dryRun: false,
        expectedAmountPaise,
      };
      const reason = migrateNotes.trim();
      if (reason) payload.reason = reason;

      const res = await migrateSubscriptionPlan(tenantId, payload);
      if (res?.success) {
        onSuccess(res?.message || 'Plan migrated successfully.');
      } else {
        setActionError(res?.message || 'Failed to execute migration.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to execute migration.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // 4. Submit Extend Period
  const handleExtendPeriod = async (e) => {
    e.preventDefault();
    setActionError(null);
    setSubmitting(true);

    try {
      const payload = {};
      const reason = extendReason.trim();
      if (reason) payload.reason = reason;

      if (extendMode === 'DAYS') {
        const parsed = parseInt(extendDays, 10);
        if (Number.isNaN(parsed) || parsed < 1 || parsed > 3650) {
          setActionError('Days must be between 1 and 3650.');
          setSubmitting(false);
          return;
        }
        payload.days = parsed;
      } else {
        if (!extendNewPeriodEnd) {
          setActionError('Please pick a new period end date.');
          setSubmitting(false);
          return;
        }
        const d = new Date(extendNewPeriodEnd);
        if (Number.isNaN(d.getTime())) {
          setActionError('New period end date is invalid.');
          setSubmitting(false);
          return;
        }
        payload.newPeriodEnd = d.toISOString();
      }

      const res = await extendSubscriptionPeriod(tenantId, payload);
      if (res?.success) {
        onSuccess(res?.message || 'Billing period extended.');
      } else {
        setActionError(res?.message || 'Failed to extend period.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to extend period.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // 5. Submit Extend Grace
  const handleExtendGrace = async (e) => {
    e.preventDefault();
    setActionError(null);

    const parsedDays = parseInt(graceDays, 10);
    if (Number.isNaN(parsedDays) || parsedDays < 1 || parsedDays > 365) {
      setActionError('Grace days must be between 1 and 365.');
      return;
    }
    if (parsedDays <= Number(effectiveGraceDays || 0)) {
      setActionError(
        `New grace days must exceed current effective days (${effectiveGraceDays}).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = { days: parsedDays };
      const reason = graceReason.trim();
      if (reason) payload.reason = reason;

      const res = await extendSubscriptionGrace(tenantId, payload);

      if (res?.success) {
        onSuccess(res?.message || 'Grace period extended.');
      } else {
        setActionError(res?.message || 'Failed to extend grace window.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to extend grace window.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // 6. Submit Block/Unblock
  const handleToggleBlock = async (e) => {
    e.preventDefault();
    setActionError(null);
    setSubmitting(true);

    try {
      let res;
      if (isCurrentlyBlocked) {
        res = await unblockSubscription(tenantId, {});
      } else {
        if (blockReason.trim().length < 3) {
          setActionError('Please provide a reason with at least 3 characters.');
          setSubmitting(false);
          return;
        }
        res = await blockSubscription(tenantId, {
          reason: blockReason.trim(),
        });
      }

      if (res?.success) {
        onSuccess(
          isCurrentlyBlocked
            ? res?.message || 'Subscription unblocked.'
            : res?.message || 'Subscription blocked.'
        );
      } else {
        setActionError(res?.message || 'Operation failed.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message || err?.message || 'Operation failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // 7. Clear Staged Plan
  const handleClearStaged = async () => {
    setActionError(null);
    setSubmitting(true);

    try {
      const res = await clearStagedSubscriptionPlan(tenantId);
      if (res?.success) {
        onSuccess(res?.message || 'Staged pending plan discarded.');
      } else {
        setActionError(res?.message || 'Failed to discard staged plan.');
      }
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to discard staged plan.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const meta = ACTION_TITLES[actionKey] || ACTION_TITLES.ASSIGN;
  const plansEmpty = !loadingPlans && plans.length === 0;

  return (
    <div className="space-y-4">
      {/* Workspace Top Header Strip */}
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
            title="Back to Subscription Overview"
          >
            <FontAwesomeIcon icon={faArrowLeft} className="text-xs" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900">{meta.title}</h4>
              <ToneBadge tone="blue" dot={false}>
                {tenantName}
              </ToneBadge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{meta.sub}</p>
          </div>
        </div>

        {/* Action Switcher Pills */}
        <div className="flex items-center gap-1 overflow-x-auto max-w-full">
          {Object.keys(ACTION_TITLES).map((key) => {
            if (key === 'CLEAR_PENDING' && !currentSubscription.pendingPlan) {
              return null;
            }
            const isActive = actionKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setActionKey(key);
                  setActionError(null);
                  setDryRunPreview(null);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-[#125FE2] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {key.replace('_', ' ')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error Banner */}
      {actionError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Action Body Forms */}
      {actionKey === 'ASSIGN' && (
        <form onSubmit={handleAssignSubmit} className={`${CARD_SHELL} space-y-4`}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Plan <span className="text-rose-500">*</span>
              </label>
              <select
                value={assignPlanId}
                onChange={(e) => setAssignPlanId(e.target.value)}
                disabled={loadingPlans || plansEmpty}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                required
              >
                {plansEmpty ? (
                  <option value="">No active plans available</option>
                ) : (
                  plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.planType || 'REGULAR'})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Billing Cycle <span className="text-rose-500">*</span>
              </label>
              <select
                value={assignCycle}
                onChange={(e) => setAssignCycle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                required
              >
                {BILLING_CYCLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Plan Source / Mode <span className="text-rose-500">*</span>
              </label>
              <select
                value={assignSource}
                onChange={(e) => setAssignSource(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                required
              >
                <option value="COMPLIMENTARY">Complimentary (Zero-Cost)</option>
                <option value="PAID_OFFLINE">Paid Offline (Bank / Cash / UPI)</option>
                <option value="REQUIRE_ONLINE_PAYMENT">
                  Require Online Payment (Creates Link)
                </option>
              </select>
            </div>
          </div>

          {assignSource === 'COMPLIMENTARY' && (
            <label className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 cursor-pointer w-fit">
              <input
                type="checkbox"
                checked={assignNoExpiry}
                onChange={(e) => setAssignNoExpiry(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 accent-[#125FE2]"
              />
              <span className="font-semibold">Non-expiring grant (no period end)</span>
            </label>
          )}

          {assignSource === 'REQUIRE_ONLINE_PAYMENT' && (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex items-center gap-2">
              <FontAwesomeIcon icon={faCheckCircle} className="text-[#125FE2] shrink-0" />
              <span>Online checkout link will be created. No offline payment record or expiry override is sent.</span>
            </div>
          )}

          {/* Conditional Offline Payment Metadata */}
          {assignSource === 'PAID_OFFLINE' && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <span className="text-xs font-bold text-slate-800 block">
                Offline Payment Record
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Method
                  </label>
                  <select
                    value={assignPaymentMethod}
                    onChange={(e) => setAssignPaymentMethod(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  >
                    {OFFLINE_PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Transaction / UTR Reference <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={assignPaymentRef}
                    onChange={(e) => setAssignPaymentRef(e.target.value)}
                    placeholder="e.g. UTR12345678"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Amount Received (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={assignAmountInr}
                    onChange={(e) => setAssignAmountInr(e.target.value)}
                    placeholder="e.g. 4999.00"
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={assignPaidAt}
                    onChange={(e) => setAssignPaidAt(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Internal Audit Notes (Optional)
            </label>
            <input
              type="text"
              value={assignNotes}
              onChange={(e) => setAssignNotes(e.target.value)}
              placeholder="e.g. Granted promotional trial tier per executive approval"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingPlans || plansEmpty}
              className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={faCompass}
                className={submitting ? 'animate-spin' : ''}
              />
              <span>{submitting ? 'Assigning...' : 'Assign Plan Now'}</span>
            </button>
          </div>
        </form>
      )}

      {actionKey === 'MIGRATE' && (
        <div className={`${CARD_SHELL} space-y-4`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Plan <span className="text-rose-500">*</span>
              </label>
              <select
                value={migrateTargetPlanId}
                onChange={(e) => {
                  setMigrateTargetPlanId(e.target.value);
                  setDryRunPreview(null);
                }}
                disabled={loadingPlans || plansEmpty}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
              >
                {plansEmpty ? (
                  <option value="">No active plans available</option>
                ) : (
                  plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.planType || 'REGULAR'})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Billing Cycle <span className="text-rose-500">*</span>
              </label>
              <select
                value={migrateTargetCycle}
                onChange={(e) => {
                  setMigrateTargetCycle(e.target.value);
                  setDryRunPreview(null);
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
              >
                {BILLING_CYCLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Migration Audit Notes
            </label>
            <input
              type="text"
              value={migrateNotes}
              onChange={(e) => setMigrateNotes(e.target.value)}
              placeholder="e.g. Workspace requested scale-up to Pro Tier"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs"
            />
          </div>

          {/* Proration Calculation Box */}
          {dryRunPreview && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/60">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <FontAwesomeIcon icon={faCalculator} className="text-[#125FE2]" />
                  Proration Breakdown Preview
                </span>
                <ToneBadge tone="emerald" dot={false}>
                  Live Calculation
                </ToneBadge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className={TILE_SHELL}>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">
                    Unused Current Credit
                  </span>
                  <span className="font-bold text-slate-800 tnum">
                    {formatInr(dryRunPreview.unusedCreditPaise ?? dryRunPreview.creditPaise ?? 0)}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">
                    New Plan Prorated
                  </span>
                  <span className="font-bold text-slate-800 tnum">
                    {formatInr(dryRunPreview.newPlanCostPaise ?? dryRunPreview.newCostPaise ?? 0)}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">
                    Net Payable Now
                  </span>
                  <span className="font-bold text-[#125FE2] tnum text-sm">
                    {formatInr(getPreviewExpectedAmount(dryRunPreview) ?? 0)}
                  </span>
                </div>

                <div className={TILE_SHELL}>
                  <span className="text-[10px] text-slate-400 font-semibold uppercase">
                    Effective Timing
                  </span>
                  <span className="font-semibold text-slate-800 truncate">
                    {dryRunPreview.effectiveImmediately === false
                      ? 'Next Billing Cycle'
                      : dryRunPreview.effectiveTiming || 'Immediate'}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleMigrateDryRun}
              disabled={dryRunning || plansEmpty || !migrateTargetPlanId}
              className="btn-secondary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-1.5"
            >
              <FontAwesomeIcon
                icon={faCalculator}
                className={dryRunning ? 'animate-spin' : ''}
              />
              <span>{dryRunning ? 'Calculating...' : 'Preview Proration (Dry-Run)'}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary h-9 px-4 text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleMigrateConfirm}
                disabled={submitting || !dryRunPreview}
                title={!dryRunPreview ? 'Run dry-run preview first' : 'Execute migration'}
                className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                <FontAwesomeIcon
                  icon={faRightLeft}
                  className={submitting ? 'animate-spin' : ''}
                />
                <span>{submitting ? 'Migrating...' : 'Confirm & Execute Migration'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {actionKey === 'EXTEND' && (
        <form onSubmit={handleExtendPeriod} className={`${CARD_SHELL} space-y-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setExtendMode('DAYS')}
              className={`p-3 rounded-xl border text-left transition-all ${
                extendMode === 'DAYS'
                  ? 'bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15'
                  : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700'
              }`}
            >
              <span className="text-xs font-bold block text-slate-800">
                Extend by Days
              </span>
              <span className="text-[11px] text-slate-400">
                Add an explicit number of days to the current end date.
              </span>
            </button>

            <button
              type="button"
              onClick={() => setExtendMode('DATE')}
              className={`p-3 rounded-xl border text-left transition-all ${
                extendMode === 'DATE'
                  ? 'bg-[#125FE2]/[0.05] border-[#125FE2] ring-2 ring-[#125FE2]/15'
                  : 'bg-[#F8FAFC] border-slate-200/80 text-slate-700'
              }`}
            >
              <span className="text-xs font-bold block text-slate-800">
                Explicit End Date
              </span>
              <span className="text-[11px] text-slate-400">
                Pick an absolute calendar date for the new period end.
              </span>
            </button>
          </div>

          {extendMode === 'DAYS' ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Days to Extend (1 to 3650) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                max="3650"
                value={extendDays}
                onChange={(e) => setExtendDays(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium"
                required
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Period End Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={extendNewPeriodEnd}
                onChange={(e) => setExtendNewPeriodEnd(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Extension Reason (Optional)
            </label>
            <input
              type="text"
              value={extendReason}
              onChange={(e) => setExtendReason(e.target.value)}
              placeholder="e.g. Goodwill extension following support escalation"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={faCalendarPlus}
                className={submitting ? 'animate-spin' : ''}
              />
              <span>{submitting ? 'Extending...' : 'Extend Period'}</span>
            </button>
          </div>
        </form>
      )}

      {actionKey === 'GRACE' && (
        <form onSubmit={handleExtendGrace} className={`${CARD_SHELL} space-y-4`}>
          <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-900 space-y-1">
            <span className="font-bold block">Grace Extension Policy</span>
            <p>
              Grace periods may only be lengthened, never shortened. Current effective policy is{' '}
              <strong>{effectiveGraceDays} days</strong>.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Total Grace Days (must exceed {effectiveGraceDays}){' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min={Number(effectiveGraceDays || 0) + 1}
              max="365"
              value={graceDays}
              onChange={(e) => setGraceDays(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Reason for Grace Extension
            </label>
            <input
              type="text"
              value={graceReason}
              onChange={(e) => setGraceReason(e.target.value)}
              placeholder="e.g. Awaiting client procurement cycle payment"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={faClock}
                className={submitting ? 'animate-spin' : ''}
              />
              <span>{submitting ? 'Extending...' : 'Lengthen Grace Window'}</span>
            </button>
          </div>
        </form>
      )}

      {actionKey === 'BLOCK' && (
        <form onSubmit={handleToggleBlock} className={`${CARD_SHELL} space-y-4`}>
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
              isCurrentlyBlocked
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                : 'bg-rose-50/80 border-rose-200 text-rose-900'
            }`}
          >
            <span className="font-bold block">
              {isCurrentlyBlocked
                ? 'Restore Subscription Access'
                : 'Suspend Subscription Access'}
            </span>
            <p>
              {isCurrentlyBlocked
                ? 'Unblocking will immediately restore workspace service and reset billing access flags.'
                : 'Blocking immediately suspends tenant login, active webhook processing, and AutoPay charges.'}
            </p>
          </div>

          {!isCurrentlyBlocked && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Suspension Reason (3 to 500 characters){' '}
                <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="Explain why this subscription is being suspended..."
                rows={3}
                className="w-full p-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                required
                minLength={3}
                maxLength={500}
              />
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`h-9 px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 ${
                isCurrentlyBlocked
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              <FontAwesomeIcon
                icon={isCurrentlyBlocked ? faShieldAlt : faBan}
                className={submitting ? 'animate-spin' : ''}
              />
              <span>
                {submitting
                  ? 'Processing...'
                  : isCurrentlyBlocked
                  ? 'Unblock Subscription'
                  : 'Block Subscription'}
              </span>
            </button>
          </div>
        </form>
      )}

      {actionKey === 'CLEAR_PENDING' && (
        <div className={`${CARD_SHELL} space-y-4`}>
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1">
            <span className="font-bold block">Discard Scheduled Migration</span>
            <p>
              Clearing the staged plan will keep the tenant on their current plan at the end of the billing period without applying the scheduled migration.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Keep Staged Plan
            </button>
            <button
              type="button"
              onClick={handleClearStaged}
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={faTrashAlt}
                className={submitting ? 'animate-spin' : ''}
              />
              <span>{submitting ? 'Discarding...' : 'Discard Staged Plan'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubLifecycleActionsPanel;
```

---

```jsx
// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubAddOnsView.jsx (do not remove this comment)
import React, { useState, useEffect } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faPuzzlePiece,
  faPlus,
  faTimes,
  faBan,
  faSyncAlt,
  faCheckCircle,
  faExclamationTriangle,
  faInfoCircle,
} from '@fortawesome/free-solid-svg-icons';
import { ToneBadge } from '../../../TenantBadges';
import { formatDate, formatDateTime } from '../../../../tenant.constants';
import { getAddOnsCatalog } from '../../../../../../api/tenants';
import {
  grantTenantAddOn,
  revokeTenantAddOn,
} from '../../../../../../api/subscriptions';

const CARD_SHELL =
  'p-4 rounded-2xl bg-white border border-slate-200/80 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.04)]';

const formatInr = (paise) => {
  if (paise === null || paise === undefined) return '—';
  return `₹${(Number(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const getStatusTone = (status = '') => {
  switch (String(status).toUpperCase()) {
    case 'ACTIVE':
      return 'emerald';
    case 'EXPIRED':
      return 'amber';
    case 'REVOKED':
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
};

const parseCatalogList = (res) => {
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.data?.addOns)) return res.data.addOns;
  if (Array.isArray(res?.data?.items)) return res.data.items;
  if (Array.isArray(res?.data?.catalog)) return res.data.catalog;
  if (Array.isArray(res?.addOns)) return res.addOns;
  return [];
};

const SubAddOnsView = ({
  tenantId,
  addOns = [],
  onUpdated,
  notify,
}) => {
  // Grant Panel State
  const [showGrantPanel, setShowGrantPanel] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);

  const [selectedAddOnId, setSelectedAddOnId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [expiresAt, setExpiresAt] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantError, setGrantError] = useState(null);

  // Revoke Inline State
  const [revokingId, setRevokingId] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeLoading, setRevokeLoading] = useState(false);

  useEffect(() => {
    if (!showGrantPanel) return;
    let mounted = true;
    const loadCatalog = async () => {
      setLoadingCatalog(true);
      try {
        const res = await getAddOnsCatalog();
        const list = parseCatalogList(res).filter((a) => {
          if (!a) return false;
          if (a.status && String(a.status).toUpperCase() === 'INACTIVE') return false;
          if (a.isActive === false) return false;
          return true;
        });
        if (mounted) {
          setCatalog(list);
          setSelectedAddOnId((prev) => prev || list[0]?.id || '');
        }
      } catch {
        if (mounted) {
          setCatalog([]);
        }
      } finally {
        if (mounted) setLoadingCatalog(false);
      }
    };
    loadCatalog();
    return () => {
      mounted = false;
    };
  }, [showGrantPanel]);

  const selectedCatalogAddOn = catalog.find((a) => a.id === selectedAddOnId);
  const isOneTimeTopup =
    selectedCatalogAddOn?.type === 'ONE_TIME_TOPUP' ||
    selectedCatalogAddOn?.billingType === 'ONE_TIME_TOPUP';

  const isCatalogEmpty = !loadingCatalog && catalog.length === 0;

  const handleGrantSubmit = async (e) => {
    e.preventDefault();
    if (!tenantId) return;
    setGrantError(null);

    if (!selectedAddOnId) {
      setGrantError('No add-on catalog items configured yet.');
      return;
    }

    const parsedQty = parseInt(quantity, 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1 || parsedQty > 1000) {
      setGrantError('Quantity must be between 1 and 1000.');
      return;
    }

    setGranting(true);
    try {
      const payload = {
        addOnId: selectedAddOnId,
        quantity: parsedQty,
      };
      if (!isOneTimeTopup && expiresAt) {
        const d = new Date(expiresAt);
        if (Number.isNaN(d.getTime())) {
          setGrantError('Expiry date is invalid.');
          setGranting(false);
          return;
        }
        payload.expiresAt = d.toISOString();
      }
      if (grantReason.trim()) payload.reason = grantReason.trim();

      const res = await grantTenantAddOn(tenantId, payload);
      if (res?.success) {
        setShowGrantPanel(false);
        setQuantity('1');
        setExpiresAt('');
        setGrantReason('');
        if (typeof onUpdated === 'function') {
          await onUpdated('Add-on granted to workspace.');
        } else {
          notify?.('success', 'Add-on granted to workspace.');
        }
      } else {
        const msg = res?.message || 'Failed to grant add-on.';
        setGrantError(msg);
      }
    } catch (err) {
      setGrantError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to grant add-on.'
      );
    } finally {
      setGranting(false);
    }
  };

  const handleConfirmRevoke = async (tenantAddOnId) => {
    if (!tenantId || !tenantAddOnId) return;
    setRevokeLoading(true);

    try {
      const payload = revokeReason.trim()
        ? { reason: revokeReason.trim() }
        : {};
      const res = await revokeTenantAddOn(tenantId, tenantAddOnId, payload);
      if (res?.success) {
        setRevokingId(null);
        setRevokeReason('');
        if (typeof onUpdated === 'function') {
          await onUpdated('Add-on revoked successfully.');
        } else {
          notify?.('success', 'Add-on revoked.');
        }
      } else {
        notify?.('error', res?.message || 'Failed to revoke add-on.');
      }
    } catch (err) {
      notify?.(
        'error',
        err?.response?.data?.message ||
          err?.message ||
          'Failed to revoke add-on.'
      );
    } finally {
      setRevokeLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#125FE2]/10 text-[#125FE2] flex items-center justify-center shrink-0">
            <FontAwesomeIcon icon={faPuzzlePiece} className="text-sm" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900">
                Workspace Add-Ons &amp; Quota Packs
              </h4>
              <ToneBadge tone={addOns.length > 0 ? 'blue' : 'slate'} dot={false}>
                {addOns.length} Total
              </ToneBadge>
            </div>
            <p className="text-xs text-slate-500">
              View active add-on subscriptions, grant complimentary quota packs, or revoke existing add-ons.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowGrantPanel((prev) => !prev);
            setGrantError(null);
          }}
          className={`h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
            showGrantPanel
              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              : 'bg-[#125FE2] hover:bg-[#0F54D0] text-white shadow-sm'
          }`}
        >
          <FontAwesomeIcon
            icon={showGrantPanel ? faTimes : faPlus}
            className="text-xs"
          />
          <span>{showGrantPanel ? 'Close Grant Panel' : 'Grant Add-On'}</span>
        </button>
      </div>

      {/* Inline Grant Add-On Panel */}
      {showGrantPanel && (
        <form
          onSubmit={handleGrantSubmit}
          className={`${CARD_SHELL} border-[#125FE2]/30 bg-[#125FE2]/[0.02] space-y-4`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-slate-200/70">
            <div>
              <h5 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Grant Add-On Package to Tenant
              </h5>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Immediately provisions add-on entitlements to this workspace.
              </p>
            </div>
            {selectedCatalogAddOn?.type && (
              <ToneBadge tone="blue" dot={false}>
                Type: {selectedCatalogAddOn.type}
              </ToneBadge>
            )}
          </div>

          {grantError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
              <FontAwesomeIcon icon={faExclamationTriangle} className="shrink-0" />
              <span>{grantError}</span>
            </div>
          )}

          {isCatalogEmpty ? (
            <div className="py-8 text-center space-y-1.5 rounded-xl bg-white border border-dashed border-slate-200">
              <FontAwesomeIcon icon={faPuzzlePiece} className="text-2xl text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">
                No add-on catalog items configured yet.
              </p>
              <p className="text-[11px] text-slate-400 max-w-md mx-auto">
                The dedicated Add-Ons catalog module is not configured yet. Active grants for this tenant are still listed below.
              </p>
            </div>
          ) : (
            <>
              <div
                className={`grid grid-cols-1 ${
                  isOneTimeTopup ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                } gap-3`}
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Add-On <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedAddOnId}
                    onChange={(e) => setSelectedAddOnId(e.target.value)}
                    disabled={loadingCatalog || isCatalogEmpty}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    required
                  >
                    {loadingCatalog ? (
                      <option value="">Loading catalog...</option>
                    ) : (
                      catalog.map((addon) => (
                        <option key={addon.id} value={addon.id}>
                          {addon.name}{' '}
                          {addon.pricePaise !== undefined
                            ? `(${formatInr(addon.pricePaise)})`
                            : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quantity (1 – 1000) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    required
                  />
                </div>

                {!isOneTimeTopup && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expires At (Optional)
                    </label>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                    />
                  </div>
                )}
              </div>

              {isOneTimeTopup && (
                <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200/80 text-[11px] text-slate-600 flex items-center gap-2">
                  <FontAwesomeIcon icon={faInfoCircle} className="text-slate-400" />
                  <span>
                    This add-on is a <strong>ONE_TIME_TOPUP</strong> and does not use an expiration date.
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Grant Reason / Notes (Optional)
                </label>
                <input
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="e.g. Complimentary extra agent pack for Q3 campaign"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs focus:ring-2 focus:ring-[#125FE2]/20 focus:border-[#125FE2]"
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
            <button
              type="button"
              onClick={() => setShowGrantPanel(false)}
              className="btn-secondary h-9 px-4 text-xs rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={granting || !selectedAddOnId || isCatalogEmpty}
              className="h-9 px-4 rounded-xl bg-[#125FE2] hover:bg-[#0F54D0] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <FontAwesomeIcon
                icon={granting ? faSyncAlt : faCheckCircle}
                className={`text-xs ${granting ? 'animate-spin' : ''}`}
              />
              <span>{granting ? 'Granting...' : 'Confirm Grant Add-On'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Active & Historical Add-Ons Table */}
      <div className={`${CARD_SHELL} p-0 overflow-hidden`}>
        {addOns.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-1.5">
            <FontAwesomeIcon
              icon={faPuzzlePiece}
              className="text-2xl text-slate-300"
            />
            <p className="font-semibold text-slate-600">
              No add-ons attached to this tenant
            </p>
            <p className="text-[11px] text-slate-400">
              Use &ldquo;Grant Add-On&rdquo; above to assign additional quota packs or feature add-ons.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Add-On Package</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Qty</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Granted / Expires</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {addOns.map((item) => {
                  const id = item.id || item.tenantAddOnId;
                  const name =
                    item.name || item.addOn?.name || item.addOnName || 'Add-On';
                  const code = item.code || item.addOn?.code || '';
                  const type =
                    item.type || item.addOn?.type || 'RECURRING';
                  const status = item.status || 'ACTIVE';
                  const isActive = String(status).toUpperCase() === 'ACTIVE';
                  const isConfirmingRevoke = revokingId === id;

                  return (
                    <React.Fragment key={id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-800">{name}</div>
                          {code && (
                            <div className="font-mono text-[10.5px] text-slate-400">
                              {code}
                            </div>
                          )}
                          {item.reason && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Note: {item.reason}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone="slate" dot={false}>
                            {type}
                          </ToneBadge>
                        </td>

                        <td className="py-3 px-3 font-mono font-bold text-slate-800">
                          ×{item.quantity ?? 1}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <ToneBadge tone={getStatusTone(status)}>
                            {status}
                          </ToneBadge>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-500 tnum">
                          <div>
                            Granted:{' '}
                            {formatDate(item.grantedAt || item.createdAt)}
                          </div>
                          <div>
                            Expires:{' '}
                            {item.expiresAt
                              ? formatDateTime(item.expiresAt)
                              : 'Never / Period Bound'}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRevokingId(isConfirmingRevoke ? null : id);
                                setRevokeReason('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <FontAwesomeIcon
                                icon={faBan}
                                className="text-[10px]"
                              />
                              <span>Revoke</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>

                      {isConfirmingRevoke && (
                        <tr className="bg-rose-50/60">
                          <td colSpan={6} className="p-3">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                                <span className="text-xs font-bold text-rose-900 whitespace-nowrap">
                                  Confirm Revoke:
                                </span>
                                <input
                                  type="text"
                                  value={revokeReason}
                                  onChange={(e) =>
                                    setRevokeReason(e.target.value)
                                  }
                                  placeholder="Optional reason for revoking this add-on..."
                                  className="h-8 px-2.5 rounded-lg border border-rose-200 bg-white text-xs text-slate-800 flex-1"
                                />
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRevokingId(null)}
                                  className="btn-secondary h-8 px-3 text-xs rounded-lg"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={revokeLoading}
                                  onClick={() => handleConfirmRevoke(id)}
                                  className="h-8 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                                >
                                  <FontAwesomeIcon
                                    icon={revokeLoading ? faSyncAlt : faBan}
                                    className={
                                      revokeLoading ? 'animate-spin' : ''
                                    }
                                  />
                                  <span>
                                    {revokeLoading
                                      ? 'Revoking...'
                                      : 'Confirm Revoke'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default SubAddOnsView;
```
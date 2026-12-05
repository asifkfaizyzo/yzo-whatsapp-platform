Here is the new **`StyledDateFilter` Component Specification** section to append directly into your **SudoReply Modal & Sub-Tab UI Design System Blueprint**, followed by the complete refactored file for **`SubPlanLifecycleView.jsx`**.

---

### Section to Add to the Design System Blueprint

Add this under **Section 8 ("Form Controls & Interactive Inputs")** as item **8.D**:

````markdown
### D. `StyledDateFilter` Calendar & DateTime Picker

Always use the project's centralized `StyledDateFilter` component (`components/common/StyledDateFilter`) whenever an input requires picking a calendar date or datetime (e.g. grace period extension, subscription period overrides, audit log ranges). **Never use native `<input type="date">` or `<input type="datetime-local">`**.

#### Key Props & Features:

- **Portal Rendering:** Renders into `document.body` via React Portal with automatic upward/downward viewport collision detection.
- **`enableTime` (Boolean):** Enables an integrated 12-hour (AM/PM) time picker with native `T` separator emission (`YYYY-MM-DDTHH:mm`).
- **Min/Max Constraints:** Supports `minDate` and `maxDate` boundaries with disabled visual states.
- **Active Clear Button:** Automatically displays a clear (`X`) button when a date is selected.

#### 1. Standard Date Picker (Date Only)

```jsx
import StyledDateFilter from "components/common/StyledDateFilter"; // adjust relative path

<StyledDateFilter
  label="Target Effective Date"
  date={selectedDate}
  setDate={setSelectedDate}
  minDate={new Date().toLocaleDateString("en-CA")}
  placeholder="Select effective date..."
/>;
```
````

#### 2. DateTime Picker (Date + Time)

```jsx
<StyledDateFilter
  label="Grace Window Expiry"
  date={graceEndsAt}
  setDate={setGraceEndsAt}
  enableTime={true}
  defaultTime="23:59"
  minDate={new Date().toLocaleDateString("en-CA")}
  placeholder="Select date and time..."
/>
```

````

---

### Full Refactored File: `SubPlanLifecycleView.jsx`

Here is the complete replacement for `SubPlanLifecycleView.jsx`. It upgrades all cards, action buttons, typography, metric badges, and banners to match `CreateTenantModal.jsx` while keeping 100% of your business logic, entitlement calculations, props, and FontAwesome icons intact.

```jsx
// admin-web/src/pages/Tenants/comps/modals/tabs/subscription/SubPlanLifecycleView.jsx (do not remove this comment)
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCreditCard,
  faCalendarAlt,
  faClock,
  faExclamationTriangle,
  faCheckCircle,
  faShieldAlt,
  faBan,
  faRepeat,
  faCompass,
  faRightLeft,
  faCalendarPlus,
  faHourglassHalf,
  faTrashAlt,
  faUsers,
  faAddressBook,
  faComments,
  faInfoCircle,
} from '@fortawesome/free-solid-svg-icons';
import {
  SubscriptionStatusBadge,
  AutoPayBadge,
  ToneBadge,
} from '../../../../TenantBadges';
import {
  PLAN_SOURCE_LABELS,
  BILLING_CYCLE_LABELS,
  formatDate,
  formatDateTime,
  getDaysRemaining,
} from '../../../../../tenant.constants';

const CARD_SHELL =
  'bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]';
const TILE_SHELL =
  'flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60';
const LABEL_SHELL =
  'text-[11px] font-medium text-slate-500 flex items-center gap-1.5';

// Backend returns entitlements as { key, value, source, ... } objects and usage as
// { entitlements: { [key]: { used, ... } } }. Unwrap defensively to avoid NaN.
const unwrapEntitlementValue = (entry) => {
  if (entry && typeof entry === 'object' && !Array.isArray(entry) && 'value' in entry) {
    return entry.value;
  }
  return entry;
};

const getLimitForKeys = (entitlements = {}, keys = []) => {
  for (const k of keys) {
    if (entitlements?.[k] !== undefined && entitlements?.[k] !== null) {
      return unwrapEntitlementValue(entitlements[k]);
    }
  }
  return undefined;
};

const getUsedForKeys = (usage = {}, entitlementKeys = [], legacyKeys = []) => {
  const bucket = usage?.entitlements;
  if (bucket && typeof bucket === 'object') {
    for (const k of [...entitlementKeys, ...legacyKeys]) {
      const entry = bucket[k];
      if (entry !== undefined && entry !== null) {
        if (typeof entry === 'object' && !Array.isArray(entry) && 'used' in entry) {
          const n = Number(entry.used);
          if (Number.isFinite(n)) return n;
        } else {
          const n = Number(entry);
          if (Number.isFinite(n)) return n;
        }
      }
    }
  }
  for (const k of legacyKeys) {
    const v = usage?.[k];
    if (v !== undefined && v !== null) {
      if (typeof v === 'object' && !Array.isArray(v) && 'used' in v) {
        const n = Number(v.used);
        if (Number.isFinite(n)) return n;
      } else {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
      }
    }
  }
  for (const k of entitlementKeys) {
    const v = usage?.[k];
    if (v !== undefined && v !== null) {
      if (typeof v === 'object' && !Array.isArray(v) && 'used' in v) {
        const n = Number(v.used);
        if (Number.isFinite(n)) return n;
      } else {
        const n = Number(v);
        if (Number.isFinite(n)) return n;
      }
    }
  }
  return 0;
};

const renderAllowance = (used, limit) => {
  const rawLimit = unwrapEntitlementValue(limit);
  const usedNum = Number.isFinite(Number(used)) ? Number(used) : 0;
  const usedLabel = usedNum.toLocaleString();
  if (rawLimit === -1 || Number(rawLimit) === -1) {
    return (
      <>
        {usedLabel}{' '}
        <span className="text-xs font-semibold text-emerald-600">/ Unlimited</span>
      </>
    );
  }
  if (rawLimit !== undefined && rawLimit !== null) {
    const n = Number(rawLimit);
    if (Number.isFinite(n)) {
      return (
        <>
          {usedLabel} <span className="text-xs font-normal text-slate-500">/ {n.toLocaleString()}</span>
        </>
      );
    }
  }
  return '— / —';
};

const SubPlanLifecycleView = ({
  subscription = {},
  autopay = {},
  usage = {},
  entitlements = {},
  effectiveGraceDays = 14,
  onTriggerAction,
}) => {
  const daysLeft = getDaysRemaining(subscription.periodEnd);
  const graceDaysLeft = getDaysRemaining(subscription.graceEndsAt);
  const pendingPlan = subscription.pendingPlan || null;
  const isBlocked = Boolean(subscription.block);

  return (
    <div className="space-y-4">
      {/* 1. Critical Lifecycle Banners */}
      {isBlocked && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200/90 flex items-start justify-between flex-wrap gap-3 shadow-[0_1px_2px_rgba(225,29,72,0.04)]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0 mt-0.5">
              <FontAwesomeIcon icon={faBan} className="text-sm" />
            </div>
            <div className="text-xs space-y-0.5 min-w-0">
              <p className="font-bold text-rose-900 text-sm tracking-tight">
                Subscription Access Suspended
              </p>
              <p className="text-rose-700 font-medium">
                Reason:{' '}
                {typeof subscription.block === 'string'
                  ? subscription.block
                  : subscription.block?.reason ||
                    'Access restricted by Superadmin.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTriggerAction('BLOCK')}
            className="h-8 px-3 rounded-xl bg-white border border-rose-300 hover:bg-rose-100/80 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs shrink-0"
          >
            <FontAwesomeIcon icon={faShieldAlt} />
            <span>Manage Suspension</span>
          </button>
        </div>
      )}

      {subscription.inGrace && !isBlocked && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200/90 flex items-start justify-between flex-wrap gap-3 shadow-[0_1px_2px_rgba(245,158,11,0.04)]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <FontAwesomeIcon icon={faHourglassHalf} className="text-sm" />
            </div>
            <div className="text-xs space-y-0.5 min-w-0">
              <p className="font-bold text-amber-950 text-sm tracking-tight">
                Subscription Currently in Grace Period
              </p>
              <p className="text-amber-800 font-medium tnum">
                Grace expires on {formatDateTime(subscription.graceEndsAt)}
                {graceDaysLeft !== null ? ` (${graceDaysLeft} days remaining)` : ''}.
                Auto-deletion scheduled for {formatDate(subscription.dataDeletionDate)}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTriggerAction('GRACE')}
            className="h-8 px-3 rounded-xl bg-white border border-amber-300 hover:bg-amber-100/80 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs shrink-0"
          >
            <FontAwesomeIcon icon={faClock} />
            <span>Extend Grace Window</span>
          </button>
        </div>
      )}

      {pendingPlan && (
        <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200/90 flex items-start justify-between flex-wrap gap-3 shadow-[0_1px_2px_rgba(99,102,241,0.04)]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
              <FontAwesomeIcon icon={faClock} className="text-sm" />
            </div>
            <div className="text-xs space-y-0.5 min-w-0">
              <p className="font-bold text-indigo-950 text-sm tracking-tight">
                Staged Plan Scheduled for Next Billing Cycle
              </p>
              <p className="text-indigo-800 font-medium">
                Migrating to{' '}
                <strong className="text-indigo-950 font-bold">{pendingPlan.targetPlanName || pendingPlan.targetPlanId}</strong> (
                {pendingPlan.targetBillingCycle}) effective from{' '}
                {formatDate(pendingPlan.effectiveAt || subscription.periodEnd)}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTriggerAction('CLEAR_PENDING')}
            className="h-8 px-3 rounded-xl bg-white border border-indigo-300 hover:bg-indigo-100/80 text-indigo-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs shrink-0"
          >
            <FontAwesomeIcon icon={faTrashAlt} />
            <span>Discard Staged Plan</span>
          </button>
        </div>
      )}

      {subscription.cancelRequestedAt && (
        <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-800 flex items-center gap-2.5">
          <FontAwesomeIcon icon={faInfoCircle} className="text-amber-600 text-sm shrink-0" />
          <span>
            Owner requested subscription cancellation on{' '}
            <strong className="font-semibold text-amber-900">{formatDateTime(subscription.cancelRequestedAt)}</strong>. Workspace will downgrade at period end.
          </span>
        </div>
      )}

      {/* 2. Main 12-Column Responsive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 8 Cols: Plan Hero & Diagnostics Cards */}
        <div className="lg:col-span-8 space-y-4">
          {/* Plan Header Hero */}
          <div className={`${CARD_SHELL} flex items-center justify-between flex-wrap gap-3`}>
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#125FE2] text-white flex items-center justify-center shrink-0 shadow-[0_4px_10px_-2px_rgba(18,95,226,0.35)]">
                <FontAwesomeIcon icon={faCreditCard} className="text-base" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-slate-900 tracking-tight truncate">
                    {subscription.planName || 'No Active Plan Assigned'}
                  </h3>
                  <SubscriptionStatusBadge
                    state={subscription.state}
                    inGrace={subscription.inGrace}
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1 font-medium flex items-center gap-1.5 flex-wrap">
                  <span>
                    {subscription.planType
                      ? `Tier: ${subscription.planType}`
                      : 'Tier: Standard'}
                  </span>
                  <span className="text-slate-300">•</span>
                  <span>
                    {BILLING_CYCLE_LABELS[subscription.billingCycle] ||
                      subscription.billingCycle ||
                      'Monthly'}{' '}
                    Cycle
                  </span>
                  <span className="text-slate-300">•</span>
                  <span>
                    Source:{' '}
                    {PLAN_SOURCE_LABELS[subscription.planSource] ||
                      subscription.planSource ||
                      'Admin Direct'}
                  </span>
                </p>
              </div>
            </div>

            <ToneBadge
              tone={subscription.moneyReceived ? 'emerald' : 'slate'}
              dot={false}
              icon={subscription.moneyReceived ? faCheckCircle : faClock}
            >
              {subscription.moneyReceived
                ? 'Payment Verified'
                : 'No Payment Recorded'}
            </ToneBadge>
          </div>

          {/* Billing Dates & Period Grid */}
          <div className={CARD_SHELL}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon icon={faCalendarAlt} className="text-xs text-[#125FE2]" />
                <span>Billing Period &amp; State Registry</span>
              </h4>
              <span className="text-[11px] text-slate-400">Current schedule</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Plan Activated</span>
                <span className="text-sm font-semibold text-slate-800 tnum mt-0.5 truncate">
                  {formatDate(subscription.planActivatedAt)}
                </span>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Current Period Start</span>
                <span className="text-sm font-semibold text-slate-800 tnum mt-0.5 truncate">
                  {formatDate(subscription.periodStart)}
                </span>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Current Period End</span>
                <span className="text-sm font-semibold text-slate-800 tnum mt-0.5 truncate">
                  {formatDate(subscription.periodEnd)}
                </span>
                <span className="text-[11px] text-slate-400 font-medium tnum truncate">
                  {daysLeft !== null
                    ? daysLeft >= 0
                      ? `${daysLeft} days remaining`
                      : `Ended ${Math.abs(daysLeft)} days ago`
                    : '—'}
                </span>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Stored Database State</span>
                <span className="text-sm font-semibold text-slate-800 mt-0.5 truncate">
                  {subscription.storedState || subscription.state || 'NONE'}
                </span>
              </div>
            </div>
          </div>

          {/* AutoPay & Grace Policy Grid */}
          <div className={CARD_SHELL}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon icon={faRepeat} className="text-xs text-[#125FE2]" />
                <span>AutoPay Mandate &amp; Grace Policy</span>
              </h4>
              <span className="text-[11px] text-slate-400">Retention rules</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>AutoPay Mandate</span>
                <div className="mt-1">
                  <AutoPayBadge status={autopay?.status} />
                </div>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Mandate Method</span>
                <span className="text-sm font-semibold text-slate-800 mt-0.5 truncate">
                  {autopay?.method ||
                    (autopay?.status === 'NOT_APPLICABLE' || subscription.planSource === 'ADMIN_ASSIGNED'
                      ? 'Not Applicable (Offline)'
                      : 'Not Configured')}
                </span>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Grace Ends At</span>
                <span className="text-sm font-semibold text-slate-800 tnum mt-0.5 truncate">
                  {formatDate(subscription.graceEndsAt) || '—'}
                </span>
                <span className="text-[11px] text-slate-400 font-medium tnum truncate">
                  Policy: {effectiveGraceDays} days grace
                </span>
              </div>

              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>Data Deletion Date</span>
                <span className="text-sm font-semibold text-slate-800 tnum mt-0.5 truncate">
                  {formatDate(subscription.dataDeletionDate) || '—'}
                </span>
                <span className="text-[11px] text-slate-400 font-medium tnum truncate">
                  {subscription.inGrace ? `Debt: ${subscription.graceDebtDays ?? 0} days` : 'Not in Grace'}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Entitlement Usage Mini-Grid */}
          <div className={CARD_SHELL}>
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon icon={faCheckCircle} className="text-xs text-[#125FE2]" />
                <span>Primary Resource Allowances</span>
              </h4>
              <span className="text-[11px] text-slate-400">Used / Allocated</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Team Members / Agents */}
              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>
                  <FontAwesomeIcon icon={faUsers} className="text-[10px] text-slate-400" />
                  Team Agents
                </span>
                <span className="text-sm font-bold text-slate-800 tnum mt-0.5">
                  {(() => {
                    const hasPlan = Boolean(subscription?.planId || subscription?.plan?.id);
                    const limitRaw = getLimitForKeys(entitlements, ['MAX_AGENTS', 'maxAgents', 'maxTeamMembers', 'MAX_TEAM_MEMBERS']);
                    const limit = limitRaw !== undefined ? limitRaw : (!hasPlan ? 0 : undefined);
                    const used = getUsedForKeys(usage, ['MAX_AGENTS', 'maxAgents', 'maxTeamMembers', 'MAX_TEAM_MEMBERS'], ['teamMembers', 'agentCount', 'agents', 'totalAgents']);
                    return renderAllowance(used, limit);
                  })()}
                </span>
              </div>

              {/* Audience Contacts */}
              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>
                  <FontAwesomeIcon icon={faAddressBook} className="text-[10px] text-slate-400" />
                  Audience Contacts
                </span>
                <span className="text-sm font-bold text-slate-800 tnum mt-0.5">
                  {(() => {
                    const hasPlan = Boolean(subscription?.planId || subscription?.plan?.id);
                    const limitRaw = getLimitForKeys(entitlements, ['MAX_CONTACTS', 'maxContacts', 'maxAudienceContacts', 'MAX_AUDIENCE_CONTACTS']);
                    const limit = limitRaw !== undefined ? limitRaw : (!hasPlan ? 0 : undefined);
                    const used = getUsedForKeys(usage, ['MAX_CONTACTS', 'maxContacts', 'maxAudienceContacts', 'MAX_AUDIENCE_CONTACTS'], ['contacts', 'contactCount', 'audienceContacts']);
                    return renderAllowance(used, limit);
                  })()}
                </span>
              </div>

              {/* Monthly Broadcasts */}
              <div className={TILE_SHELL}>
                <span className={LABEL_SHELL}>
                  <FontAwesomeIcon icon={faComments} className="text-[10px] text-slate-400" />
                  Monthly Broadcasts
                </span>
                <span className="text-sm font-bold text-slate-800 tnum mt-0.5">
                  {(() => {
                    const hasPlan = Boolean(subscription?.planId || subscription?.plan?.id);
                    const limitRaw = getLimitForKeys(entitlements, ['MAX_BROADCASTS_PER_MONTH', 'maxBroadcastsPerMonth', 'maxBroadcasts', 'MAX_BROADCASTS']);
                    const limit = limitRaw !== undefined ? limitRaw : (!hasPlan ? 0 : undefined);
                    const used = getUsedForKeys(usage, ['MAX_BROADCASTS_PER_MONTH', 'maxBroadcastsPerMonth', 'maxBroadcasts', 'MAX_BROADCASTS'], ['broadcasts', 'broadcastsCount', 'broadcastCount']);
                    return renderAllowance(used, limit);
                  })()}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Lifecycle Command Action Triggers */}
        <div className="lg:col-span-4 space-y-3">
          <div className={CARD_SHELL}>
            <div className="pb-3 border-b border-slate-100 space-y-0.5">
              <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon icon={faShieldAlt} className="text-xs text-[#125FE2]" />
                <span>Subscription Governance</span>
              </h4>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Execute proration, overrides, and billing changes directly on this tenant.
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => onTriggerAction('ASSIGN')}
                className="w-full p-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-[#125FE2]/[0.05] hover:border-[#125FE2]/30 text-left transition-all flex items-start gap-3 group"
              >
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-[#125FE2] flex items-center justify-center shrink-0 group-hover:bg-[#125FE2] group-hover:text-white group-hover:border-[#125FE2] shadow-xs transition-all">
                  <FontAwesomeIcon icon={faCompass} className="text-xs" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-[#125FE2] transition-colors">
                    Assign Plan
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    Complimentary or offline paid direct plan assignment.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onTriggerAction('MIGRATE')}
                className="w-full p-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-[#125FE2]/[0.05] hover:border-[#125FE2]/30 text-left transition-all flex items-start gap-3 group"
              >
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-[#125FE2] flex items-center justify-center shrink-0 group-hover:bg-[#125FE2] group-hover:text-white group-hover:border-[#125FE2] shadow-xs transition-all">
                  <FontAwesomeIcon icon={faRightLeft} className="text-xs" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-[#125FE2] transition-colors">
                    Migrate Plan Tier
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    Upgrade/downgrade with live proration calculations.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onTriggerAction('EXTEND')}
                className="w-full p-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-[#125FE2]/[0.05] hover:border-[#125FE2]/30 text-left transition-all flex items-start gap-3 group"
              >
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-[#125FE2] flex items-center justify-center shrink-0 group-hover:bg-[#125FE2] group-hover:text-white group-hover:border-[#125FE2] shadow-xs transition-all">
                  <FontAwesomeIcon icon={faCalendarPlus} className="text-xs" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-[#125FE2] transition-colors">
                    Extend Period
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    Lengthen current period end date without charging.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onTriggerAction('GRACE')}
                className="w-full p-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-amber-500/[0.06] hover:border-amber-300 text-left transition-all flex items-start gap-3 group"
              >
                <div className="w-8 h-8 rounded-lg bg-white border border-slate-200/80 text-amber-600 flex items-center justify-center shrink-0 group-hover:bg-amber-500 group-hover:text-white group-hover:border-amber-500 shadow-xs transition-all">
                  <FontAwesomeIcon icon={faClock} className="text-xs" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800 group-hover:text-amber-800 transition-colors">
                    Extend Grace Window
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    Override policy grace days to delay data deletion.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onTriggerAction('BLOCK')}
                className={`w-full p-3 rounded-xl border text-left transition-all flex items-start gap-3 group ${
                  isBlocked
                    ? 'border-emerald-200/80 bg-emerald-50/50 hover:bg-emerald-50 hover:border-emerald-300'
                    : 'border-slate-200/80 bg-[#F8FAFC] hover:bg-rose-50/70 hover:border-rose-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg bg-white border flex items-center justify-center shrink-0 shadow-xs transition-all ${
                    isBlocked
                      ? 'border-emerald-200 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white group-hover:border-emerald-600'
                      : 'border-slate-200/80 text-rose-600 group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-600'
                  }`}
                >
                  <FontAwesomeIcon
                    icon={isBlocked ? faShieldAlt : faBan}
                    className="text-xs"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold transition-colors ${
                      isBlocked
                        ? 'text-emerald-900 group-hover:text-emerald-800'
                        : 'text-slate-800 group-hover:text-rose-900'
                    }`}
                  >
                    {isBlocked
                      ? 'Unblock Subscription'
                      : 'Block Subscription'}
                  </div>
                  <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                    {isBlocked
                      ? 'Restore access to active workspace.'
                      : 'Immediately suspend tenant subscription access.'}
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SubPlanLifecycleView;
````

Whenever you're ready, share the next file (`SubLimitsOverridesView.jsx`, `SubAddOnsView.jsx`, `SubBillingHistoryView.jsx`, `TenantIntegrationsTab.jsx`, or any other modal/tab) and we will continue!

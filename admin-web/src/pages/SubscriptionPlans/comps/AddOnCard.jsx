// admin-web/src/pages/SubscriptionPlans/comps/AddOnCard.jsx (do not remove this comment)
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faLock,
  faUsers,
  faRotate,
  faBolt,
  faLayerGroup,
  faCheck,
  faToggleOn,
  faListCheck,
} from '@fortawesome/free-solid-svg-icons';
import { formatRupees } from '../plans.constants';
import AddOnActionsMenu from './AddOnActionsMenu';

/**
 * Resolves the entitlement display data from the discrete model:
 * { entitlementKey, entitlementValue, entitlementLabel, entitlementUnit }
 */
const resolveEntitlementBadge = (addOn) => {
  if (!addOn) return null;

  // Discrete single-entitlement structure
  if (addOn.entitlementKey) {
    const key = addOn.entitlementKey;
    const val = addOn.entitlementValue;
    const label = addOn.entitlementLabel || key;
    const unit = addOn.entitlementUnit;

    if (typeof val === 'number') {
      const formattedVal = `+${val.toLocaleString('en-IN')}${unit ? ` ${unit}` : ''}`;
      return {
        type: 'number',
        badge: formattedVal,
        label,
        icon: faCheck,
      };
    }

    if (typeof val === 'boolean') {
      return {
        type: 'boolean',
        badge: val ? 'Feature Enabled' : 'Disabled',
        label,
        icon: faToggleOn,
      };
    }

    if (Array.isArray(val)) {
      return {
        type: 'array',
        badge: val.join(', '),
        label,
        icon: faListCheck,
      };
    }

    return {
      type: 'raw',
      badge: String(val),
      label,
      icon: faCheck,
    };
  }

  // Fallback for legacy dictionary format if present
  if (addOn.entitlements && typeof addOn.entitlements === 'object') {
    const entries = Object.entries(addOn.entitlements);
    if (entries.length > 0) {
      const [firstKey, firstVal] = entries[0];
      return {
        type: 'legacy',
        badge: typeof firstVal === 'number' ? `+${firstVal.toLocaleString('en-IN')}` : String(firstVal),
        label: firstKey,
        icon: faCheck,
      };
    }
  }

  return null;
};

export default function AddOnCard({
  addOn,
  onEdit,
  onToggleStatus,
  onDelete,
  isLoading = false,
}) {
  const isRecurring = addOn.type === 'RECURRING';
  const entitlement = resolveEntitlementBadge(addOn);
  const linkedPlans = addOn.linkedPlans || [];
  const isEditLocked = Boolean(addOn.isLocked || addOn.locks?.editLocked);
  const activeSubscribers = addOn.activeSubscribers ?? addOn.activeSubscribersCount ?? addOn.locks?.liveHolders ?? 0;

  const cycleDisplay = isRecurring
    ? addOn.billingCycle === 'ANNUAL'
      ? '/year'
      : addOn.billingCycle === 'QUARTERLY'
      ? '/quarter'
      : '/month'
    : 'one-time';

  return (
    <div
      className={`group relative flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-all duration-200 ${
        addOn.isActive
          ? 'border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.03)] hover:border-[#125FE2]/30 hover:shadow-md'
          : 'border-slate-200/60 bg-slate-50/80 opacity-80'
      }`}
    >
      <div>
        {/* Header Badges & Actions */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Type Pill */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${
                isRecurring
                  ? 'border border-[#BFDBFE]/70 bg-[#EBF2FE] text-[#125FE2]'
                  : 'border border-indigo-200/70 bg-indigo-50 text-indigo-700'
              }`}
            >
              <FontAwesomeIcon icon={isRecurring ? faRotate : faBolt} className="text-[10px]" />
              {isRecurring ? 'Recurring Add-On' : 'One-Time Pack'}
            </span>

            {/* Active / Inactive Pill */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                addOn.isActive
                  ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700'
                  : 'border border-slate-200 bg-slate-100 text-slate-600'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  addOn.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              {addOn.isActive ? 'Active' : 'Inactive'}
            </span>

            {/* Edit Lock Indicator */}
            {isEditLocked && (
              <span
                title="Price, type, and entitlement changes are locked because active tenants or checkouts depend on this add-on."
                className="inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              >
                <FontAwesomeIcon icon={faLock} className="text-[10px]" />
                Price Locked
              </span>
            )}
          </div>

          <AddOnActionsMenu
            addOn={addOn}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onDelete={onDelete}
            isLoading={isLoading}
          />
        </div>

        {/* Title & Description */}
        <div className="mt-3">
          <h4 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#125FE2] transition-colors">
            {addOn.name}
          </h4>
          <p className="mt-1 line-clamp-2 text-xs text-slate-500 leading-relaxed min-h-[32px]">
            {addOn.description || 'No description provided.'}
          </p>
        </div>

        {/* Pricing */}
        <div className="mt-3.5 flex items-baseline gap-1.5 border-y border-slate-100 py-2.5">
          <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tnum">
            {formatRupees(addOn.price)}
          </span>
          <span className="text-xs font-medium text-slate-500">
            {cycleDisplay}
          </span>
        </div>

        {/* Entitlements Delta Chips */}
        <div className="mt-3.5">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
            Capability / Quota Grant
          </p>
          {entitlement ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE]/80 bg-[#EBF2FE] px-2.5 py-1 text-xs font-semibold text-[#1E40AF]">
                <FontAwesomeIcon icon={entitlement.icon} className="text-[10px] text-[#125FE2]" />
                <span className="tnum">{entitlement.badge}</span>
              </span>
              <span className="text-xs text-slate-500 font-medium">
                ({entitlement.label})
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-400 italic">No direct quota increments configured</p>
          )}
        </div>
      </div>

      {/* Footer: Linked Base Plans & Subscribers */}
      <div className="mt-4 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
          <span className="flex items-center gap-1.5 font-medium text-slate-600">
            <FontAwesomeIcon icon={faLayerGroup} className="text-[#125FE2] text-[11px]" />
            Allowed Plans ({linkedPlans.length}):
          </span>

          <span
            className="flex items-center gap-1 text-[11px] font-medium text-slate-500"
            title={`${activeSubscribers} active tenant subscriptions currently hold this add-on`}
          >
            <FontAwesomeIcon icon={faUsers} className="text-[10px] text-slate-400" />
            <span className="tnum">{activeSubscribers}</span> active
          </span>
        </div>

        {linkedPlans.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {linkedPlans.slice(0, 3).map((plan) => (
              <span
                key={plan.id}
                className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
              >
                {plan.name}
              </span>
            ))}
            {linkedPlans.length > 3 && (
              <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 tnum">
                +{linkedPlans.length - 3} more
              </span>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-amber-800 italic bg-amber-50 rounded-lg px-2 py-1 border border-amber-200/80 font-medium">
            Unlinked (Not purchasable on any plan)
          </p>
        )}
      </div>
    </div>
  );
}
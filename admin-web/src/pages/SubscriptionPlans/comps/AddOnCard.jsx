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
      className={`group relative flex flex-col justify-between rounded-2xl border p-5 transition-all duration-200 ${
        addOn.isActive
          ? 'border-gray-200 bg-white shadow-xs hover:border-[#125FE2]/30 hover:shadow-md'
          : 'border-gray-200 bg-gray-50/70 opacity-80'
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
                  ? 'bg-[#125FE2] text-white shadow-xs'
                  : 'bg-[#DBEAFE] text-[#1E40AF]'
              }`}
            >
              <FontAwesomeIcon icon={isRecurring ? faRotate : faBolt} className="text-[10px]" />
              {isRecurring ? 'Recurring Add-On' : 'One-Time Pack'}
            </span>

            {/* Active / Inactive Pill */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                addOn.isActive
                  ? 'border border-[#BFDBFE] bg-[#EBF2FE] text-[#125FE2]'
                  : 'border border-gray-200 bg-gray-100 text-gray-500'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  addOn.isActive ? 'bg-[#125FE2]' : 'bg-gray-400'
                }`}
              />
              {addOn.isActive ? 'Active' : 'Inactive'}
            </span>

            {/* Edit Lock Indicator */}
            {isEditLocked && (
              <span
                title="Price, type, and entitlement changes are locked because active tenants or checkouts depend on this add-on."
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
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
          <h4 className="text-base font-semibold text-gray-900 group-hover:text-[#125FE2] transition-colors">
            {addOn.name}
          </h4>
          <p className="mt-1 line-clamp-2 text-xs text-gray-500 leading-relaxed min-h-[32px]">
            {addOn.description || 'No description provided.'}
          </p>
        </div>

        {/* Pricing */}
        <div className="mt-3 flex items-baseline gap-1.5 border-y border-gray-100 py-2.5">
          <span className="text-2xl font-bold tracking-tight text-gray-900">
            {formatRupees(addOn.price)}
          </span>
          <span className="text-xs font-medium text-gray-500">
            {cycleDisplay}
          </span>
        </div>

        {/* Entitlements Delta Chips */}
        <div className="mt-3">
          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">
            Capability / Quota Grant
          </p>
          {entitlement ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BFDBFE]/80 bg-[#EBF2FE] px-2.5 py-1 text-xs font-semibold text-[#1E40AF]">
                <FontAwesomeIcon icon={entitlement.icon} className="text-[10px] text-[#125FE2]" />
                {entitlement.badge}
              </span>
              <span className="text-xs text-gray-500 font-medium">
                ({entitlement.label})
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-gray-400 italic">No direct quota increments configured</p>
          )}
        </div>
      </div>

      {/* Footer: Linked Base Plans & Subscribers */}
      <div className="mt-4 pt-3 border-t border-gray-100">
        <div className="flex items-center justify-between text-xs text-gray-500 mb-2">
          <span className="flex items-center gap-1.5 font-medium text-gray-600">
            <FontAwesomeIcon icon={faLayerGroup} className="text-[#125FE2] text-[11px]" />
            Allowed Plans ({linkedPlans.length}):
          </span>

          <span
            className="flex items-center gap-1 text-[11px] font-medium text-gray-500"
            title={`${activeSubscribers} active tenant subscriptions currently hold this add-on`}
          >
            <FontAwesomeIcon icon={faUsers} className="text-[10px] text-gray-400" />
            {activeSubscribers} active
          </span>
        </div>

        {linkedPlans.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {linkedPlans.slice(0, 3).map((plan) => (
              <span
                key={plan.id}
                className="inline-flex items-center rounded-md bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700"
              >
                {plan.name}
              </span>
            ))}
            {linkedPlans.length > 3 && (
              <span className="inline-flex items-center rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-500">
                +{linkedPlans.length - 3} more
              </span>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-amber-700 italic bg-amber-50 rounded-md px-2 py-1 border border-amber-200">
            Unlinked (Not purchasable on any plan)
          </p>
        )}
      </div>
    </div>
  );
}
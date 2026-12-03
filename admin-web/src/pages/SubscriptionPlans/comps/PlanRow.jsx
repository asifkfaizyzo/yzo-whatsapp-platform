// admin-web/src/pages/SubscriptionPlans/comps/PlanRow.jsx (do not remove this comment)
import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faUsers,
  faWandMagicSparkles,
  faClock,
  faGlobe,
  faLink,
  faLock,
  faTag,
} from '@fortawesome/free-solid-svg-icons';
import { PlanActionsMenu } from './PlanActionsMenu';
import { formatRupees } from '../plans.constants';

const VISIBILITY_META = {
  PUBLIC: {
    label: 'Public',
    icon: faGlobe,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200/80',
  },
  HIDDEN: {
    label: 'Hidden',
    icon: faLink,
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
  },
  ADMIN_ONLY: {
    label: 'Admin Only',
    icon: faLock,
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200/80',
  },
};

export const PlanRow = ({
  plan,
  onEdit,
  onToggleStatus,
  onArchive,
  onDelete,
  onClone,
}) => {
  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = Boolean(plan.isPromo);
  const isActive = plan.status === 'ACTIVE';
  const isInactive = plan.status === 'INACTIVE';
  const isArchived = plan.status === 'ARCHIVED';

  // CUSTOM plans are always hidden from the catalog, so they keep the "Admin Only" badge
  const visMeta = isCustom
    ? VISIBILITY_META.ADMIN_ONLY
    : VISIBILITY_META[plan.visibility] || VISIBILITY_META.PUBLIC;

  return (
    <tr
      className={`group transition-colors ${
        isArchived
          ? 'opacity-60 bg-slate-50/70'
          : isInactive
          ? 'bg-amber-50/15 hover:bg-amber-50/30'
          : 'hover:bg-[#125FE2]/[0.025]'
      }`}
    >
      {/* Plan Name & Type */}
      <td className="px-5 py-3.5 whitespace-nowrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-slate-900 group-hover:text-[#125FE2] transition-colors">
              {plan.name}
            </span>

            {isCustom && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-violet-50 text-violet-700 border border-violet-200/80">
                <FontAwesomeIcon icon={faWandMagicSparkles} className="w-2.5 h-2.5" /> Custom
              </span>
            )}

            {isPromo && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200/80">
                <FontAwesomeIcon icon={faWandMagicSparkles} className="w-2.5 h-2.5" /> Promo
              </span>
            )}

            {plan.isOfferExpired && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full bg-rose-50 text-rose-600 border border-rose-200">
                <FontAwesomeIcon icon={faClock} className="w-2.5 h-2.5" /> Expired
              </span>
            )}

            {plan.badgeText && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20">
                <FontAwesomeIcon icon={faTag} className="w-2.5 h-2.5" /> {plan.badgeText}
              </span>
            )}
          </div>

          {plan.description && (
            <p className="text-xs text-slate-500 max-w-xs truncate mt-0.5">
              {plan.description}
            </p>
          )}
        </div>
      </td>

      {/* Visibility */}
      <td className="px-5 py-3.5 whitespace-nowrap">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${visMeta.badgeClass}`}
        >
          <FontAwesomeIcon icon={visMeta.icon} className="w-3 h-3" />
          <span>{visMeta.label}</span>
        </span>
      </td>

      {/* Monthly Price */}
      <td className="px-5 py-3.5 whitespace-nowrap tabular-nums">
        <div className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold text-slate-900">
            {formatRupees(plan.monthlyPrice)}
          </span>
          <span className="text-[11px] font-medium text-slate-400">/ mo</span>
        </div>
        {plan.annualPrice != null && (
          <div className="text-[11px] text-slate-400">
            {formatRupees(plan.annualPrice)} / yr
          </div>
        )}
      </td>

      {/* Trial */}
      <td className="px-5 py-3.5 whitespace-nowrap text-xs">
        {plan.hasTrial ? (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#125FE2]/10 text-[#125FE2] border border-[#125FE2]/20 tabular-nums">
            {plan.trialDays} Days
          </span>
        ) : (
          <span className="text-xs font-medium text-slate-400">No trial</span>
        )}
      </td>

      {/* Active Subscribers */}
      <td className="px-5 py-3.5 whitespace-nowrap text-xs font-semibold text-slate-700 tabular-nums">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-slate-200/80">
          <FontAwesomeIcon icon={faUsers} className="w-3.5 h-3.5 text-slate-400" />
          <span>{plan.activeSubscribers || 0}</span>
        </div>
      </td>

      {/* Status */}
      <td className="px-5 py-3.5 whitespace-nowrap">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold rounded-full border ${
            isActive
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
              : isInactive
              ? 'bg-amber-50 text-amber-700 border-amber-200/80'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isActive
                ? 'bg-emerald-500'
                : isInactive
                ? 'bg-amber-500'
                : 'bg-slate-400'
            }`}
          />
          {plan.statusLabel ||
            (isActive ? 'Active' : isInactive ? 'Deprecated' : 'Archived')}
        </span>
      </td>

      {/* Actions */}
      <td className="px-5 py-3.5 whitespace-nowrap text-right">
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

export default PlanRow;
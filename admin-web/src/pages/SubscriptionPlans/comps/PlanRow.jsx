// admin-web/src/pages/SubscriptionPlans/comps/PlanRow.jsx (do not remove this comment)
import React from 'react';
import { Tag, Users, ShieldAlert, Sparkles } from 'lucide-react';
import { PlanActionsMenu } from './PlanActionsMenu';

export const PlanRow = ({ plan, onEdit, onToggleStatus, onDelete }) => {
  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = plan.planType === 'PROMO';
  const isActive = plan.status === 'ACTIVE';

  return (
    <tr className={`border-b border-gray-100 hover:bg-blue-50/30 transition-colors ${!isActive ? 'opacity-70 bg-gray-50/40' : ''}`}>
      {/* Plan Name & Type */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-900">{plan.name}</span>
              {isCustom && (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-purple-50 text-purple-700 border border-purple-200">
                  Custom
                </span>
              )}
              {isPromo && (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-50 text-amber-700 border border-amber-200">
                  Promo
                </span>
              )}
              {plan.badgeText && (
                <span className="px-2 py-0.5 text-[10px] font-medium rounded bg-blue-50 text-blue-700 border border-blue-200">
                  {plan.badgeText}
                </span>
              )}
            </div>
            {plan.description && (
              <p className="text-xs text-gray-500 max-w-xs truncate mt-0.5">{plan.description}</p>
            )}
          </div>
        </div>
      </td>

      {/* Visibility */}
      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-600 capitalize">
        {plan.visibility?.toLowerCase().replace(/_/g, ' ')}
      </td>

      {/* Monthly Price */}
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="text-sm font-bold text-gray-900">₹{plan.monthlyPrice}</div>
        <div className="text-[11px] text-gray-400">/ month</div>
      </td>

      {/* Trial */}
      <td className="px-6 py-4 whitespace-nowrap text-xs">
        {plan.hasTrial ? (
          <span className="text-blue-600 bg-blue-50 px-2 py-0.5 rounded font-medium">
            {plan.trialDays} Days
          </span>
        ) : (
          <span className="text-gray-400">No trial</span>
        )}
      </td>

      {/* Active Subscribers */}
      <td className="px-6 py-4 whitespace-nowrap text-xs text-gray-700 font-medium">
        <div className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-gray-400" />
          <span>{plan.activeSubscribers || 0}</span>
        </div>
      </td>

      {/* Status */}
      <td className="px-6 py-4 whitespace-nowrap">
        <span
          className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
            isActive
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-gray-100 text-gray-600 border border-gray-200'
          }`}
        >
          {plan.status}
        </span>
      </td>

      {/* Actions */}
      <td className="px-6 py-4 whitespace-nowrap text-right">
        <PlanActionsMenu
          plan={plan}
          onEdit={onEdit}
          onToggleStatus={onToggleStatus}
          onDelete={onDelete}
        />
      </td>
    </tr>
  );
};
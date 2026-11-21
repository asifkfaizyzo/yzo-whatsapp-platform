// admin-web/src/pages/SubscriptionPlans/comps/PlanCard.jsx (do not remove this comment)
import React from 'react';
import { Check, ShieldAlert, Sparkles, Tag, Users } from 'lucide-react';
import { PlanActionsMenu } from './PlanActionsMenu';

export const PlanCard = ({ plan, onEdit, onToggleStatus, onDelete }) => {
  const isCustom = plan.planType === 'CUSTOM';
  const isPromo = plan.planType === 'PROMO';
  const isActive = plan.status === 'ACTIVE';

  const monthlyPrice = plan.monthlyPrice ?? 0;
  const originalPrice = plan.originalPrice;
  const resolved = plan.resolvedEntitlements || {};

  return (
    <div
      className={`bg-white rounded-2xl border transition-all duration-200 flex flex-col justify-between relative overflow-hidden shadow-sm hover:shadow-md ${
        !isActive
          ? 'border-gray-200 opacity-75 bg-gray-50/50'
          : isCustom
          ? 'border-purple-200 ring-1 ring-purple-100'
          : isPromo
          ? 'border-amber-200 ring-1 ring-amber-100'
          : 'border-gray-200 hover:border-blue-300'
      }`}
    >
      {/* Header Badge Strip */}
      <div className="p-6 pb-4 border-b border-gray-100">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-1 text-xs font-semibold rounded-full ${
                isActive
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-gray-100 text-gray-600 border border-gray-200'
              }`}
            >
              {plan.status}
            </span>

            {isCustom && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> Custom
              </span>
            )}

            {isPromo && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Promo
              </span>
            )}

            {plan.badgeText && (
              <span className="px-2.5 py-1 text-xs font-medium rounded-full bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1">
                <Tag className="w-3 h-3" /> {plan.badgeText}
              </span>
            )}
          </div>

          <PlanActionsMenu
            plan={plan}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onDelete={onDelete}
          />
        </div>

        <h3 className="text-xl font-bold text-gray-900 tracking-tight">{plan.name}</h3>
        {plan.description && (
          <p className="text-xs text-gray-500 mt-1 line-clamp-2">{plan.description}</p>
        )}
        {isCustom && plan.customTenantId && (
          <p className="text-xs font-mono text-purple-600 bg-purple-50 px-2 py-0.5 rounded mt-2 inline-block">
            Tenant: {plan.customTenantId}
          </p>
        )}
      </div>

      {/* Pricing Section */}
      <div className="p-6 py-4 bg-gray-50/50 border-b border-gray-100">
        <div className="flex items-baseline gap-2">
          {originalPrice != null && (
            <span className="text-sm font-medium text-gray-400 line-through">
              ₹{originalPrice}
            </span>
          )}
          <span className="text-3xl font-extrabold text-gray-900">₹{monthlyPrice}</span>
          <span className="text-xs font-medium text-gray-500">/ month</span>
        </div>

        {/* Cycles list */}
        <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
          {plan.quarterlyPrice != null && (
            <span>Qtr: <strong className="text-gray-700">₹{plan.quarterlyPrice}</strong></span>
          )}
          {plan.annualPrice != null && (
            <span>Ann: <strong className="text-gray-700">₹{plan.annualPrice}</strong></span>
          )}
        </div>

        {plan.hasTrial && (
          <div className="mt-2 text-xs font-medium text-blue-600 bg-blue-50 px-2.5 py-1 rounded-md inline-block">
            {plan.trialDays}-Day Free Trial Included
          </div>
        )}
      </div>

      {/* Key Entitlements List */}
      <div className="p-6 pt-4 flex-1">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">
          Entitlement Highlights
        </p>

        <ul className="space-y-2 text-xs text-gray-600">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxAgents === -1 ? 'Unlimited' : resolved.maxAgents}</strong> Team Seats
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxContacts === -1 ? 'Unlimited' : resolved.maxContacts}</strong> Contacts
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxAutomations === -1 ? 'Unlimited' : resolved.maxAutomations}</strong> Automation Flows
            </span>
          </li>

          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>{resolved.maxBroadcasts === -1 ? 'Unlimited' : resolved.maxBroadcasts}</strong> Broadcasts / mo
            </span>
          </li>

          {resolved.enableWhatsappCalling && (
            <li className="flex items-center gap-2 text-emerald-700">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>WhatsApp Calling Enabled</span>
            </li>
          )}
        </ul>
      </div>

      {/* Footer info */}
      <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1 font-medium">
          <Users className="w-3.5 h-3.5 text-gray-400" />
          {plan.activeSubscribers || 0} active subscribers
        </span>
        <span className="capitalize text-gray-400">{plan.visibility?.toLowerCase().replace(/_/g, ' ')}</span>
      </div>
    </div>
  );
};
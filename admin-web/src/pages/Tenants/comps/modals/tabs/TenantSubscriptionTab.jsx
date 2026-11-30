// admin-web/src/pages/Tenants/comps/modals/tabs/TenantSubscriptionTab.jsx
import {
  CreditCard,
  Calendar,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Repeat,
} from 'lucide-react';
import {
  SubscriptionStatusBadge,
  AutoPayBadge,
  ToneBadge,
} from '../../TenantBadges';
import {
  PLAN_SOURCE_LABELS,
  BILLING_CYCLE_LABELS,
  formatDate,
  formatDateTime,
  getDaysRemaining,
} from '../../../tenant.constants';

const FieldCard = ({ label, value, sub = null, mono = false }) => (
  <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#EEF1F6] flex flex-col gap-1">
    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
      {label}
    </span>
    <span className={`text-sm font-semibold text-slate-800 ${mono ? 'tnum' : ''}`}>
      {value || '—'}
    </span>
    {sub && <span className="text-xs text-slate-400 tnum">{sub}</span>}
  </div>
);

const TenantSubscriptionTab = ({ tenant }) => {
  if (!tenant) return null;

  const sub = tenant.subscription || {};
  const autopay = tenant.autopay || {};
  const daysLeft = getDaysRemaining(sub.periodEnd);
  const graceDaysLeft = getDaysRemaining(sub.graceEndsAt);

  return (
    <div className="space-y-5">
      {/* Grace Period or Billing Block Alert */}
      {sub.inGrace && (
        <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 flex items-start gap-3">
          <AlertTriangle size={18} className="text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm space-y-0.5">
            <p className="font-semibold text-amber-800">Subscription in Grace Period</p>
            <p className="text-amber-700 tnum">
              Grace period ends on {formatDateTime(sub.graceEndsAt)}
              {graceDaysLeft !== null ? ` (${graceDaysLeft} days remaining)` : ''}.
            </p>
          </div>
        </div>
      )}

      {sub.block && (
        <div className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 flex items-start gap-3">
          <AlertTriangle size={18} className="text-rose-600 flex-shrink-0 mt-0.5" />
          <div className="text-sm space-y-0.5">
            <p className="font-semibold text-rose-800">Subscription Blocked</p>
            <p className="text-rose-700">
              {typeof sub.block === 'string' ? sub.block : 'Access restricted due to subscription state.'}
            </p>
          </div>
        </div>
      )}

      {/* Top Plan Summary Card */}
      <div className="p-4 rounded-xl bg-white border border-[#E5E9F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#125FE2]/[0.08] text-[#125FE2] flex items-center justify-center flex-shrink-0">
            <CreditCard size={19} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-slate-900">
                {sub.planName || 'No Active Plan Assigned'}
              </h3>
              <SubscriptionStatusBadge state={sub.state} inGrace={sub.inGrace} />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {sub.planType ? `Tier: ${sub.planType}` : 'Standard Tier'}
              {sub.billingCycle
                ? ` · ${BILLING_CYCLE_LABELS[sub.billingCycle] || sub.billingCycle} Billing`
                : ''}
              {sub.planSource
                ? ` · Source: ${PLAN_SOURCE_LABELS[sub.planSource] || sub.planSource}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <ToneBadge
            tone={sub.moneyReceived ? 'emerald' : 'slate'}
            dot={false}
            icon={sub.moneyReceived ? CheckCircle2 : Clock}
          >
            {sub.moneyReceived ? 'Payment Verified' : 'No Payment Recorded'}
          </ToneBadge>
        </div>
      </div>

      {/* Billing Dates & Cycle Grid */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
          <Calendar size={13} />
          Billing Period & Lifecycle
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <FieldCard
            label="Plan Activated"
            value={formatDate(sub.planActivatedAt)}
            mono
          />
          <FieldCard
            label="Current Period Start"
            value={formatDate(sub.periodStart)}
            mono
          />
          <FieldCard
            label="Current Period End"
            value={formatDate(sub.periodEnd)}
            sub={
              daysLeft !== null
                ? daysLeft >= 0
                  ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`
                  : `Ended ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} ago`
                : null
            }
            mono
          />
          <FieldCard
            label="Stored Database State"
            value={sub.storedState || sub.state || 'NONE'}
            sub={sub.cancelRequestedAt ? `Cancel requested ${formatDate(sub.cancelRequestedAt)}` : null}
          />
        </div>
      </div>

      {/* AutoPay & Grace Metadata */}
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
          <Repeat size={13} />
          AutoPay Mandate & Grace Policy
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3.5 rounded-xl bg-[#F8FAFD] border border-[#EEF1F6] flex flex-col gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              AutoPay Status
            </span>
            <div>
              <AutoPayBadge status={autopay.status} />
            </div>
          </div>

          <FieldCard
            label="Mandate Method"
            value={autopay.method || 'Not Configured'}
          />

          <FieldCard
            label="Grace Ends At"
            value={formatDate(sub.graceEndsAt)}
            sub={
              sub.graceDaysOverride !== null && sub.graceDaysOverride !== undefined
                ? `Override: ${sub.graceDaysOverride} days`
                : null
            }
            mono
          />

          <FieldCard
            label="Scheduled Data Deletion"
            value={formatDate(sub.dataDeletionDate)}
            sub={sub.graceDebtDays ? `Grace debt: ${sub.graceDebtDays} days` : null}
            mono
          />
        </div>
      </div>
    </div>
  );
};

export default TenantSubscriptionTab;